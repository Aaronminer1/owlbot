package dev.owlbot.brain;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.RSAPublicKeySpec;
import java.math.BigInteger;
import java.util.Base64;

/** Protocol checks shared by native transport and JVM tests. No Android or credentials in logs. */
final class OpenAiProtocol {
    static String callbackClient(java.util.Map<String,String> fields,String state,String existing)throws Exception {
        if(!state.equals(fields.get("state")))throw new IOException("Invalid sign-in state");
        if(fields.containsKey("error"))throw new IOException("Sign-in was not completed: "+safeCode(fields.get("error")));
        String issued=fields.getOrDefault("client_id",existing);
        if(issued==null||!issued.startsWith("oaiapp_")||(!existing.isEmpty()&&!existing.equals(issued)))throw new IOException("Account registration mismatch");
        return issued;
    }
    static JSONObject validateIdToken(String token, JSONObject jwks, String client,
                                     String nonce, String subject, long now) throws Exception {
        String[] pieces = token.split("\\.", -1);
        if (pieces.length != 3) throw new IOException("Invalid identity token");
        JSONObject header = new JSONObject(new String(Base64.getUrlDecoder().decode(pieces[0]), StandardCharsets.UTF_8));
        if (!"RS256".equals(header.optString("alg"))) throw new IOException("Unsupported identity signature");
        JSONObject key = null;
        JSONArray keys = jwks.getJSONArray("keys");
        for (int i=0;i<keys.length();i++) {
            JSONObject candidate=keys.getJSONObject(i);
            if (header.getString("kid").equals(candidate.optString("kid")) && "RSA".equals(candidate.optString("kty"))
                    && "sig".equals(candidate.optString("use", "sig")) && "RS256".equals(candidate.optString("alg", "RS256"))) key=candidate;
        }
        if (key == null) throw new IOException("Identity signing key unavailable");
        PublicKey publicKey=KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(
                new BigInteger(1,Base64.getUrlDecoder().decode(key.getString("n"))),
                new BigInteger(1,Base64.getUrlDecoder().decode(key.getString("e")))));
        Signature signature=Signature.getInstance("SHA256withRSA");
        signature.initVerify(publicKey);
        signature.update((pieces[0]+"."+pieces[1]).getBytes(StandardCharsets.US_ASCII));
        if (!signature.verify(Base64.getUrlDecoder().decode(pieces[2]))) throw new IOException("Invalid identity signature");
        JSONObject claims=new JSONObject(new String(Base64.getUrlDecoder().decode(pieces[1]),StandardCharsets.UTF_8));
        Object aud=claims.opt("aud"); boolean audience=client.equals(aud);
        if (aud instanceof JSONArray) {
            JSONArray a=(JSONArray)aud;
            for(int i=0;i<a.length();i++) if(client.equals(a.optString(i))) audience=true;
            if(a.length()>1 && !client.equals(claims.optString("azp"))) audience=false;
        }
        if (!"https://auth.openai.com".equals(claims.optString("iss")) || !audience
                || claims.optLong("exp",0)<=now || claims.optLong("nbf",0)>now+60
                || claims.optLong("iat",0)>now+60 || claims.optString("sub").isEmpty()
                || (nonce!=null && !nonce.equals(claims.optString("nonce")))
                || (!subject.isEmpty() && !subject.equals(claims.optString("sub"))))
            throw new IOException("Identity validation failed; sign in to the selected account again");
        return claims;
    }

    static JSONObject completedResponse(BufferedReader reader) throws Exception {
        StringBuilder data=new StringBuilder(); String line; int total=0;
        while((line=reader.readLine())!=null) {
            total+=line.length(); if(total>16*1024*1024) throw new IOException("OpenAI response too large");
            if(line.isEmpty()) {
                if(data.length()==0) continue;
                String payload=data.toString(); data.setLength(0);
                if("[DONE]".equals(payload)) break;
                JSONObject event=new JSONObject(payload); String type=event.optString("type");
                if("response.completed".equals(type)) {
                    JSONObject response=event.getJSONObject("response");
                    if(!"completed".equals(response.optString("status"))) throw new IOException("OpenAI response did not complete");
                    return response;
                }
                if("response.failed".equals(type)||"response.incomplete".equals(type)||"error".equals(type)||"response.error".equals(type)) {
                    JSONObject response=event.optJSONObject("response");
                    JSONObject error=response==null?event.optJSONObject("error"):response.optJSONObject("error");
                    String code=error==null?event.optString("code",type):error.optString("code",type);
                    throw new IOException("OpenAI response failed: "+safeCode(code));
                }
            } else if(line.startsWith("data:")) {
                if(data.length()>0)data.append('\n');
                data.append(line.substring(5).replaceFirst("^ ",""));
            }
        }
        throw new IOException("OpenAI stream interrupted before completion; no tool commands accepted");
    }
    static JSONObject completedJsonResponse(Reader reader)throws Exception {
        StringBuilder text=new StringBuilder();char[] chunk=new char[8192];int n;
        while((n=reader.read(chunk))!=-1){if(text.length()+n>16*1024*1024)throw new IOException("OpenAI response too large");text.append(chunk,0,n);}
        JSONObject response=new JSONObject(text.toString());
        if(!"response".equals(response.optString("object"))||!"completed".equals(response.optString("status"))||response.optJSONArray("output")==null)
            throw new IOException("OpenAI JSON response did not complete; no tool commands accepted");
        return response;
    }
    static JSONObject readResponse(BufferedReader reader,String contentType)throws Exception {
        // Some gateways label a valid Responses stream as plain text or octet-stream.
        // Inspect the framing; completion validation remains identical for every MIME type.
        reader.mark(128);int first=-1;
        for(int i=0;i<64;i++){first=reader.read();if(first==-1||(!Character.isWhitespace(first)&&first!=0xfeff))break;}
        reader.reset();
        if(first=='{')return completedJsonResponse(reader);
        if(first=='d'||first=='e'||first==':')return completedResponse(reader);
        String type=contentType==null?"missing Content-Type":contentType.replaceAll("[^A-Za-z0-9 /;=._-]","");
        throw new IOException("Unexpected OpenAI response format ("+type.substring(0,Math.min(type.length(),100))+"); no tool commands accepted");
    }
    static String safeCode(String value) { return value!=null&&value.matches("[A-Za-z0-9_.-]{1,120}")?value:"provider_error"; }
}
