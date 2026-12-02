package dev.owlbot.brain;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

/** Direct, phone-hosted OAuth. The WebView receives account status and completed results, never tokens. */
final class OpenAiClient implements AutoCloseable {
    private static final String AUTH="https://auth.openai.com", API="https://api.openai.com/v1";
    private final Activity activity;
    private final BiConsumer<String,String> emit;
    private final Supplier<String> apiKey;
    private final ExecutorService pool=Executors.newFixedThreadPool(4);
    private final ConcurrentHashMap<String,Job> jobs=new ConcurrentHashMap<>();
    private final SharedPreferences prefs;
    private JSONObject vault;
    private String notice="";
    private volatile ServerSocket listener;
    private volatile boolean closed=false;
    private int generation=0, loginGeneration=0;
    private boolean signingIn=false;
    private boolean storageReady=false;
    private final OpenAiForegroundGate foregroundGate=new OpenAiForegroundGate();
    void setForeground(boolean value){foregroundGate.setForeground(value);}
    private static final class Job { volatile boolean cancelled; volatile HttpURLConnection connection; }
    private static final class HttpFailure extends IOException {
        final int status; final String code, requestId;
        HttpFailure(int status,String code,String requestId) {
            super("OpenAI HTTP "+status+": "+code); this.status=status;this.code=code;this.requestId=requestId;
        }
    }
    OpenAiClient(Activity activity,BiConsumer<String,String> emit,Supplier<String> apiKey) {
        this.activity=activity;this.emit=emit;this.apiKey=apiKey;
        prefs=activity.getSharedPreferences("owlbot-openai-v1",0);
        try {
            vault=readVault();
            if(!vault.has("host")) vault.put("host","urn:uuid:"+UUID.randomUUID());
            if(!vault.has("accounts")) vault.put("accounts",new JSONArray());
            persist();storageReady=true;
        } catch(Exception e) {
            // Do not overwrite unreadable credentials or generate a new persisted host identity.
            vault=new JSONObject();notice="Could not unlock secure OpenAI storage. Restart the app before reconnecting.";
            try{vault.put("accounts",new JSONArray());}catch(Exception ignored){}
        }
    }
    private SecretKey key() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        String alias="owlbot-openai-v1";
        if(ks.containsAlias(alias))return ((KeyStore.SecretKeyEntry)ks.getEntry(alias,null)).getSecretKey();
        KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    private JSONObject readVault() throws Exception {
        String packed=prefs.getString("vault","");if(packed.isEmpty())return new JSONObject();
        String[] parts=packed.split("\\.",2);Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.getDecoder().decode(parts[0])));
        return new JSONObject(new String(c.doFinal(Base64.getDecoder().decode(parts[1])),StandardCharsets.UTF_8));
    }
    private synchronized void persist() throws Exception {
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
        String packed=Base64.getEncoder().encodeToString(c.getIV())+"."+
                Base64.getEncoder().encodeToString(c.doFinal(vault.toString().getBytes(StandardCharsets.UTF_8)));
        if(!prefs.edit().putString("vault",packed).commit())throw new IOException("Secure account save failed");
    }
    private synchronized JSONObject account(String id) {
        JSONArray accounts=vault.optJSONArray("accounts");
        for(int i=0;accounts!=null&&i<accounts.length();i++) {
            JSONObject a=accounts.optJSONObject(i);if(a!=null&&id.equals(a.optString("client_id")))return a;
        }
        return null;
    }
    private JSONObject selected() { return account(vault.optString("active")); }
    private static boolean usage(JSONObject a) {
        return a!=null&&Arrays.asList(a.optString("scope").split(" ")).contains("chatgpt.tokens.use.direct");
    }
    synchronized String status() {
        JSONObject result=new JSONObject();JSONArray accounts=new JSONArray();
        try {
            JSONArray saved=vault.getJSONArray("accounts");
            for(int i=0;i<saved.length();i++) {
                JSONObject a=saved.getJSONObject(i);
                accounts.put(new JSONObject().put("id",a.getString("client_id"))
                        .put("label",a.optString("email","Pending account")+" · "+(i+1))
                        .put("signedIn",!a.optString("access_token").isEmpty()).put("usage",usage(a)));
            }
            JSONObject a=selected();
            result.put("available",storageReady).put("accounts",accounts).put("active",vault.optString("active"))
                    .put("signedIn",a!=null&&!a.optString("access_token").isEmpty())
                    .put("usage",usage(a)).put("signingIn",signingIn).put("notice",notice)
                    .put("welcome",a!=null&&usage(a)&&!a.optBoolean("welcomed"));
        }catch(Exception ignored){}
        return result.toString();
    }
    private void statusEvent(){if(!closed)emit.accept("onOpenAiStatus",status());}
    synchronized void select(String id) {
        if(account(id)==null)return;
        cancelLogin();cancelAll();generation++;
        try {vault.put("active",id);notice=account(id).optString("last_error","");persist();}catch(Exception e){notice="Could not save account selection";}
        statusEvent();
    }
    synchronized void welcomeSeen() {
        try {if(selected()!=null){selected().put("welcomed",true);persist();}}catch(Exception ignored){}
        statusEvent();
    }
    synchronized void cancelLogin() {
        loginGeneration++;signingIn=false;
        try{if(listener!=null)listener.close();}catch(Exception ignored){} listener=null;
    }
    void signIn(String id) {
        final int attempt; final JSONObject prior;
        synchronized(this) {
            if(!storageReady){statusEvent();return;}
            cancelLogin();attempt=loginGeneration;prior=account(id);
            if(!id.isEmpty()&&prior==null){notice="Choose a saved account or Add account";statusEvent();return;}
            signingIn=true;notice="Complete sign-in in your browser, then return to OwlBot.";
        }
        statusEvent();
        pool.execute(()->{
            ServerSocket server=null;
            String issuedForAttempt="";
            try {
                String state=random(),nonce=random(),verifier=random();
                server=new ServerSocket(0,4,InetAddress.getByName("127.0.0.1"));server.setSoTimeout(1000);
                synchronized(this){if(attempt!=loginGeneration||closed){server.close();return;}listener=server;}
                String redirect="http://127.0.0.1:"+server.getLocalPort()+"/auth/callback";
                Map<String,String> query=new LinkedHashMap<>();
                String client=prior==null?"dynamic_agent_client":prior.getString("client_id");
                query.put("client_id",client);if(prior==null)query.put("agent_name_hint","OwlBot Brain");
                query.put("ext_agent_host_id",vault.getString("host"));
                if(prior!=null&&!prior.optString("id_token").isEmpty())query.put("id_token_hint",prior.getString("id_token"));
                if(prior!=null&&!prior.optString("email").isEmpty())query.put("login_hint",prior.getString("email"));
                query.put("response_type","code");query.put("redirect_uri",redirect);
                query.put("scope","openid profile email offline_access resource.invoke chatgpt.tokens.use.direct");
                query.put("resource",API);query.put("state",state);query.put("nonce",nonce);
                query.put("code_challenge_method","S256");query.put("code_challenge",b64(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII))));
                final String authUrl=AUTH+"/api/accounts/authorize?"+form(query);
                activity.runOnUiThread(()->{
                    synchronized(this){if(attempt!=loginGeneration||closed)return;}
                    try{activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(authUrl)));}
                    catch(Exception e){synchronized(this){notice="No browser is available for sign-in";cancelLogin();}statusEvent();}
                });
                Map<String,String> callback=null;long deadline=System.currentTimeMillis()+240000;
                while(System.currentTimeMillis()<deadline) {
                    synchronized(this){if(attempt!=loginGeneration||closed)return;}
                    try(Socket socket=server.accept()) {
                        socket.setSoTimeout(3000);
                        BufferedReader reader=new BufferedReader(new InputStreamReader(socket.getInputStream(),StandardCharsets.US_ASCII));
                        String request=reader.readLine();
                        if(request==null||request.length()>16384)continue;
                        String[] first=request.split(" ");
                        if(first.length!=3||!"GET".equals(first[0]))continue;
                        URI uri=URI.create(first[1]);
                        Map<String,String> fields=parseQuery(uri.getRawQuery());
                        boolean valid="/auth/callback".equals(uri.getPath())&&state.equals(fields.get("state"));
                        String page=valid?"Sign-in received. Return to OwlBot Brain to see the result.":"Invalid sign-in callback. Return to the browser sign-in tab.";
                        byte[] body=page.getBytes(StandardCharsets.UTF_8);
                        OutputStream out=socket.getOutputStream();
                        out.write(("HTTP/1.1 "+(valid?"200 OK":"400 Bad Request")+"\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Length: "+body.length+"\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));out.write(body);out.flush();
                        if(valid){callback=fields;break;}
                    }catch(SocketTimeoutException ignored){}
                }
                if(callback==null)throw new IOException("Sign-in timed out. Tap Continue with ChatGPT to retry.");
                String issued=OpenAiProtocol.callbackClient(callback,state,prior==null?"":client);
                issuedForAttempt=issued;
                JSONObject registration;
                synchronized(this) {
                    if(attempt!=loginGeneration||closed)return;
                    registration=account(issued);
                    if(prior==null&&registration!=null)throw new IOException("This account is already saved; select it and reconnect");
                    if(registration==null){registration=new JSONObject().put("client_id",issued);vault.getJSONArray("accounts").put(registration);}
                    persist(); // Retain the issued registration even if exchange fails.
                }
                String code=callback.get("code");if(code==null||code.isEmpty())throw new IOException("Authorization code missing");
                synchronized(this){notice="Browser sign-in received. Return to OwlBot to finish connecting.";}statusEvent();
                foregroundGate.awaitReady(()->{synchronized(this){return closed||attempt!=loginGeneration;}},120000);
                JSONObject tokens=jsonRequest(AUTH+"/api/accounts/oauth/token",form(values("grant_type","authorization_code","client_id",issued,"code",code,"code_verifier",verifier,"redirect_uri",redirect,"resource",API)),null,null,true);
                JSONObject claims=validate(tokens.getString("id_token"),issued,nonce,registration.optString("subject"));
                synchronized(this) {
                    if(attempt!=loginGeneration||closed)return;
                    JSONObject updated=new JSONObject(registration.toString());
                    updated.remove("last_error");
                    updated.put("subject",claims.getString("sub")).put("email",claims.optString("email","ChatGPT account"));
                    saveTokens(updated,tokens,false); replace(updated);vault.put("active",issued);persist();
                    generation++;cancelAll();notice=usage(updated)?"Connected. Refresh models to choose your brain and vision models.":"Signed in, but ChatGPT plan use is not enabled. Reconnect and allow plan usage.";
                }
            }catch(Exception e){synchronized(this){if(attempt==loginGeneration&&!closed){
                notice=friendly(e);
                JSONObject failed=account(issuedForAttempt);
                try{if(failed!=null){failed.put("last_error",notice);persist();}}catch(Exception ignored){}
            }}}
            finally {
                try{if(server!=null)server.close();}catch(Exception ignored){}
                synchronized(this){if(attempt==loginGeneration){listener=null;signingIn=false;}}statusEvent();
            }
        });
    }
    private JSONObject validate(String idToken,String client,String nonce,String subject)throws Exception {
        return OpenAiProtocol.validateIdToken(idToken,jsonRequest(AUTH+"/.well-known/jwks.json",null,null,null,false),client,nonce,subject,System.currentTimeMillis()/1000);
    }
    private void replace(JSONObject updated)throws Exception {
        JSONArray accounts=vault.getJSONArray("accounts");for(int i=0;i<accounts.length();i++)
            if(updated.getString("client_id").equals(accounts.getJSONObject(i).getString("client_id"))){accounts.put(i,updated);return;}
        throw new IOException("Account no longer exists");
    }
    private static void clearTokens(JSONObject a) {
        for(String key:Arrays.asList("access_token","refresh_token","id_token","scope","expires_at","earliest_refresh_at"))a.remove(key);
    }
    private static void saveTokens(JSONObject a,JSONObject tokens,boolean refresh)throws Exception {
        if(!"Bearer".equalsIgnoreCase(tokens.optString("token_type"))||tokens.optString("access_token").isEmpty())throw new IOException("Invalid token response");
        if(!refresh&&(!tokens.has("scope")||!tokens.has("id_token")))throw new IOException("Incomplete sign-in response");
        for(String key:Arrays.asList("access_token","refresh_token","id_token","scope"))if(tokens.has(key))a.put(key,tokens.get(key));
        a.put("expires_at",System.currentTimeMillis()/1000+tokens.getLong("expires_in"));
        a.put("earliest_refresh_at",tokens.optLong("earliest_refresh_at",0));
    }
    private synchronized String accessToken(int expected)throws Exception {
        if(generation!=expected)throw new IOException("Account changed");
        JSONObject a=selected();if(a==null||a.optString("access_token").isEmpty())throw new IOException("Continue with ChatGPT to connect an account");
        if(!usage(a))throw new IOException("ChatGPT plan usage is not enabled for this account");
        long now=System.currentTimeMillis()/1000;
        if(now>=a.optLong("expires_at")-90 && now>=a.optLong("earliest_refresh_at")) {
            if(a.optString("refresh_token").isEmpty())throw new IOException("Session expired. Reconnect with ChatGPT.");
            try {
                JSONObject tokens=jsonRequest(AUTH+"/api/accounts/oauth/token",form(values("grant_type","refresh_token","client_id",a.getString("client_id"),"refresh_token",a.getString("refresh_token"),"resource",API)),null,null,true);
                if(tokens.has("id_token"))validate(tokens.getString("id_token"),a.getString("client_id"),null,a.getString("subject"));
                JSONObject updated=new JSONObject(a.toString());saveTokens(updated,tokens,true);replace(updated);persist();a=updated;
            }catch(HttpFailure e) {
                if(Arrays.asList("invalid_grant","refresh_token_expired","refresh_token_reused","refresh_token_invalidated").contains(e.code)){clearTokens(a);persist();notice="Session expired. Reconnect with ChatGPT.";statusEvent();}
                throw e;
            }
        }
        if(System.currentTimeMillis()/1000>=a.optLong("expires_at"))throw new IOException("Session expired; reconnect with ChatGPT");
        if(!usage(a))throw new IOException("ChatGPT plan usage permission is unavailable");
        return a.getString("access_token");
    }
    void signOut() {
        final String id;final JSONObject saved;
        synchronized(this) {
            cancelLogin();cancelAll();generation++;
            JSONObject a=selected();if(a==null)return;id=a.optString("client_id");
            saved=new JSONObject();try{saved.put("refresh_token",a.optString("refresh_token"));clearTokens(a);persist();}catch(Exception ignored){}
            notice="Signed out locally. Ending renewable session…";
        }
        statusEvent();pool.execute(()->{
            boolean revoked=saved.optString("refresh_token").isEmpty();
            for(int retry=0;!revoked&&retry<2;retry++)try {
                JSONObject discovery=jsonRequest(AUTH+"/.well-known/openid-configuration",null,null,null,false);
                String endpoint=discovery.getString("revocation_endpoint");URI u=URI.create(endpoint);
                if(!"https".equals(u.getScheme())||!"auth.openai.com".equals(u.getHost())||u.getUserInfo()!=null||u.getPort()!=-1)throw new IOException("Invalid revocation endpoint");
                jsonRequest(endpoint,form(values("token",saved.getString("refresh_token"),"client_id",id,"token_type_hint","refresh_token")),null,null,true);revoked=true;
            }catch(Exception e){if(retry==0)try{Thread.sleep(1000);}catch(InterruptedException ignored){Thread.currentThread().interrupt();}}
            synchronized(this){notice=revoked?"Signed out.":"Signed out locally; remote revocation was not confirmed. Disconnect OwlBot in ChatGPT Settings.";}statusEvent();
        });
    }
    void request(String id,String mode,String operation,String body) {
        if(closed||id==null||!id.matches("[A-Za-z0-9_-]{1,100}"))return;
        Job job=new Job();if(jobs.putIfAbsent(id,job)!=null)return;
        final int expected; synchronized(this){expected=generation;}
        pool.execute(()->{
            JSONObject result=new JSONObject();
            try {
                result.put("id",id);
                if(!Arrays.asList("oauth","key").contains(mode)||!Arrays.asList("models","responses").contains(operation))throw new IOException("Unsupported OpenAI operation");
                String token="oauth".equals(mode)?accessToken(expected):apiKey.get();
                if(token==null||token.isEmpty())throw new IOException("Set your OpenAI API key first");
                if(job.cancelled)throw new IOException("Request cancelled");
                JSONObject data;
                if("models".equals(operation))data=jsonRequest(API+"/models",null,token,job,false);
                else {
                    JSONObject payload=new JSONObject(body);
                    payload.put("store",false).put("stream",true);
                    HttpURLConnection c=connection(API+"/responses",payload.toString(),token,job,false);
                    try {
                        check(c);
                        String type=String.valueOf(c.getContentType()).toLowerCase(Locale.ROOT);
                        BufferedReader reader=new BufferedReader(new InputStreamReader(c.getInputStream(),StandardCharsets.UTF_8));
                        data=OpenAiProtocol.readResponse(reader,type);
                    }finally{c.disconnect();}
                }
                synchronized(this){if("oauth".equals(mode)&&expected!=generation)throw new IOException("Account changed during request");}
                if(job.cancelled)throw new IOException("Request cancelled");
                result.put("ok",true).put("data",data);
            }catch(Exception e){try{result.put("ok",false).put("error",friendly(e));if(e instanceof HttpFailure){HttpFailure h=(HttpFailure)e;result.put("status",h.status).put("code",h.code).put("requestId",h.requestId);}}catch(Exception ignored){}}
            finally{jobs.remove(id);}
            if(!closed)emit.accept("onOpenAiResult",result.toString());
        });
    }
    void cancel(String id){Job j=jobs.get(id);if(j!=null){j.cancelled=true;if(j.connection!=null)j.connection.disconnect();}}
    private void cancelAll(){for(String id:jobs.keySet())cancel(id);}
    private static HttpURLConnection connection(String url,String body,String token,Job job,boolean form)throws Exception {
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(15000);c.setReadTimeout(45000);
        if(job!=null){job.connection=c;if(job.cancelled){c.disconnect();throw new IOException("Request cancelled");}}
        if(token!=null)c.setRequestProperty("Authorization","Bearer "+token);
        c.setRequestProperty("Accept","application/json, text/event-stream");
        if(body!=null){c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type",form?"application/x-www-form-urlencoded":"application/json");byte[] b=body.getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(b.length);try(OutputStream out=c.getOutputStream()){out.write(b);}}
        return c;
    }
    private static String read(InputStream stream)throws Exception {
        if(stream==null)return "";try(InputStream in=stream;ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(out.size()+n>8*1024*1024)throw new IOException("Provider response too large");out.write(b,0,n);}return out.toString("UTF-8");}
    }
    private static void check(HttpURLConnection c)throws Exception {
        int status=c.getResponseCode();if(status>=200&&status<300)return;
        String code="provider_error";
        try {JSONObject j=new JSONObject(read(c.getErrorStream()));Object error=j.opt("error");
            if(error instanceof JSONObject)code=((JSONObject)error).optString("code",((JSONObject)error).optString("type",code));
            else if(error instanceof String)code=(String)error;
            else if(j.optJSONObject("detail")!=null)code=j.getJSONObject("detail").optString("code",code);
        }catch(Exception ignored){}
        String requestId=c.getHeaderField("x-request-id");
        throw new HttpFailure(status,OpenAiProtocol.safeCode(code),requestId==null?"":requestId);
    }
    private static JSONObject jsonRequest(String url,String body,String token,Job job,boolean form)throws Exception {
        HttpURLConnection c=connection(url,body,token,job,form);
        try{check(c);String text=read(c.getInputStream());return text.isEmpty()?new JSONObject():new JSONObject(text);}finally{c.disconnect();}
    }
    private static String friendly(Exception e) {
        if(e instanceof HttpFailure)return e.getMessage();
        if(e instanceof SocketTimeoutException)return "OpenAI connection timed out; try again";
        if(e instanceof IOException&&e.getMessage()!=null&&!e.getMessage().contains("http"))return e.getMessage();
        return "OpenAI request could not complete ("+e.getClass().getSimpleName()+"). Try again.";
    }
    static Map<String,String> parseQuery(String query)throws Exception {
        Map<String,String> result=new HashMap<>();
        if(query!=null)for(String part:query.split("&")){String[] p=part.split("=",2);String name=URLDecoder.decode(p[0],"UTF-8");if(result.containsKey(name))throw new IOException("Duplicate callback field");result.put(name,URLDecoder.decode(p.length>1?p[1]:"","UTF-8"));}return result;
    }
    private static Map<String,String> values(String... pairs){ Map<String,String> result=new LinkedHashMap<>(); for(int i=0;i<pairs.length;i+=2)result.put(pairs[i],pairs[i+1]); return result; }
    private static String form(Map<String,String> values)throws Exception {
        StringJoiner joined=new StringJoiner("&");for(Map.Entry<String,String> e:values.entrySet())joined.add(URLEncoder.encode(e.getKey(),"UTF-8")+"="+URLEncoder.encode(e.getValue(),"UTF-8"));return joined.toString();
    }
    private static String random(){byte[] bytes=new byte[32];new SecureRandom().nextBytes(bytes);return b64(bytes);}
    private static String b64(byte[] b){return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
    @Override public synchronized void close(){closed=true;cancelLogin();cancelAll();pool.shutdownNow();}
}
