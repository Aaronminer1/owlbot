package dev.owlbot.brain;
import org.junit.Test;
import org.json.*;
import java.io.*;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.util.Base64;
import java.nio.charset.StandardCharsets;
import static org.junit.Assert.*;

public class OpenAiProtocolTest {
    @Test public void callbackIsBoundToAttemptAndSelectedRegistration()throws Exception {
        java.util.Map<String,String> fields=new java.util.HashMap<>();fields.put("state","fresh");fields.put("client_id","oaiapp_new");
        assertEquals("oaiapp_new",OpenAiProtocol.callbackClient(fields,"fresh",""));
        assertThrows(IOException.class,()->OpenAiProtocol.callbackClient(fields,"other",""));
        assertThrows(IOException.class,()->OpenAiProtocol.callbackClient(fields,"fresh","oaiapp_old"));
        fields.remove("client_id");assertEquals("oaiapp_old",OpenAiProtocol.callbackClient(fields,"fresh","oaiapp_old"));
        assertThrows(IOException.class,()->OpenAiProtocol.callbackClient(fields,"fresh",""));
        fields.put("client_id","dynamic_agent_client");assertThrows(IOException.class,()->OpenAiProtocol.callbackClient(fields,"fresh",""));
        fields.put("client_id","oaiapp_new");fields.put("error","access_denied");assertThrows(IOException.class,()->OpenAiProtocol.callbackClient(fields,"fresh",""));
    }
    private static String b64(byte[] b){return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
    private static String b64(String s){return b64(s.getBytes(StandardCharsets.UTF_8));}
    private static JSONObject claims()throws Exception{return new JSONObject().put("iss","https://auth.openai.com").put("aud","oaiapp_test").put("sub","test_subject").put("exp",2000).put("nonce","nonce");}
    private static KeyPair pair()throws Exception{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);return g.generateKeyPair();}
    private static JSONObject jwks(KeyPair p)throws Exception{
        RSAPublicKey k=(RSAPublicKey)p.getPublic();
        JSONObject key=new JSONObject().put("kid","test").put("kty","RSA").put("n",b64(k.getModulus().toByteArray())).put("e",b64(k.getPublicExponent().toByteArray()));
        return new JSONObject().put("keys",new JSONArray().put(key));
    }
    private static String sign(JSONObject claims,KeyPair p)throws Exception{
        String content=b64("{\"alg\":\"RS256\",\"kid\":\"test\"}")+"."+b64(claims.toString());
        Signature s=Signature.getInstance("SHA256withRSA");s.initSign(p.getPrivate());s.update(content.getBytes(StandardCharsets.US_ASCII));return content+"."+b64(s.sign());
    }
    private static void validate(String token,JSONObject keys)throws Exception{OpenAiProtocol.validateIdToken(token,keys,"oaiapp_test","nonce","test_subject",1000);}
    @Test public void verifiesSignatureAndAllIdentityBindings()throws Exception{
        KeyPair p=pair();JSONObject keys=jwks(p);validate(sign(claims(),p),keys);
        for(String field:new String[]{"iss","aud","sub","nonce"}){
            JSONObject c=claims().put(field,"wrong");assertThrows(IOException.class,()->validate(sign(c,p),keys));
        }
        JSONObject expired=claims().put("exp",999);assertThrows(IOException.class,()->validate(sign(expired,p),keys));
        JSONObject future=claims().put("nbf",2000);assertThrows(IOException.class,()->validate(sign(future,p),keys));
        assertThrows(IOException.class,()->validate(sign(claims(),pair()),keys));
        String token=sign(claims(),p);String tampered=token.substring(0,token.indexOf('.')+1)+b64(claims().put("email","attacker").toString())+token.substring(token.lastIndexOf('.'));
        assertThrows(IOException.class,()->validate(tampered,keys));
    }
    @Test public void multipleAudiencesRequireAuthorizedParty()throws Exception{
        KeyPair p=pair();JSONObject keys=jwks(p),c=claims().put("aud",new JSONArray().put("other").put("oaiapp_test"));
        assertThrows(IOException.class,()->validate(sign(c,p),keys));c.put("azp","oaiapp_test");validate(sign(c,p),keys);
    }
    private static JSONObject stream(String s)throws Exception{return OpenAiProtocol.completedResponse(new BufferedReader(new StringReader(s)));}
    @Test public void waitsForCompletedInsteadOfToolDeltas()throws Exception{
        String partial="data: {\"type\":\"response.output_item.done\",\"item\":{\"type\":\"function_call\",\"name\":\"move\"}}\n\n";
        assertThrows(IOException.class,()->stream(partial));
        assertThrows(IOException.class,()->stream(partial+"data: [DONE]\n\n"));
        JSONObject result=stream(": heartbeat\n\n"+partial+"data: {\"type\":\"response.completed\",\"response\":{\"status\":\"completed\",\"output\":[]}}\n\n");
        assertEquals("completed",result.getString("status"));
    }
    @Test public void failedAndIncompleteNeverReturnCommands()throws Exception{
        for(String type:new String[]{"response.failed","response.incomplete","error","response.error"})assertThrows(IOException.class,()->stream("data: {\"type\":\""+type+"\",\"response\":{\"error\":{\"code\":\"subscription_sharing_usage_limit_exceeded\"}}}\n\n"));
        assertThrows(IOException.class,()->stream("data: {\"type\":\"response.completed\",\"response\":{\"status\":\"incomplete\"}}\n\n"));
    }
    @Test public void completeJsonFallbackStillRequiresTerminalResponse()throws Exception {
        assertEquals("completed",OpenAiProtocol.completedJsonResponse(new StringReader("{\"object\":\"response\",\"status\":\"completed\",\"output\":[]}")).getString("status"));
        for(String status:new String[]{"in_progress","incomplete","failed"})assertThrows(IOException.class,()->OpenAiProtocol.completedJsonResponse(new StringReader("{\"object\":\"response\",\"status\":\""+status+"\",\"output\":[]}")));
        assertThrows(IOException.class,()->OpenAiProtocol.completedJsonResponse(new StringReader("{\"choices\":[],\"status\":\"completed\"}")));
    }
    @Test public void mislabeledTransportRequiresValidCompletedFraming()throws Exception {
        String sse="data: {\"type\":\"response.completed\",\"response\":{\"status\":\"completed\",\"output\":[]}}\n\n";
        assertEquals("completed",OpenAiProtocol.readResponse(new BufferedReader(new StringReader(sse)),"text/plain").getString("status"));
        String json="{\"object\":\"response\",\"status\":\"completed\",\"output\":[]}";
        assertEquals("completed",OpenAiProtocol.readResponse(new BufferedReader(new StringReader(json)),"application/octet-stream").getString("status"));
        assertThrows(IOException.class,()->OpenAiProtocol.readResponse(new BufferedReader(new StringReader("<html>login</html>")),"text/html"));
        assertThrows(IOException.class,()->OpenAiProtocol.readResponse(new BufferedReader(new StringReader("data: [DONE]\n\n")),"text/plain"));
    }
}
