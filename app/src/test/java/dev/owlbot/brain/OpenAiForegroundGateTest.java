package dev.owlbot.brain;
import org.junit.Test;
import java.io.InterruptedIOException;
import java.util.concurrent.*;
import static org.junit.Assert.*;

public class OpenAiForegroundGateTest {
    @Test public void exchangeWaitsUntilAppReturnsToForeground()throws Exception {
        OpenAiForegroundGate gate=new OpenAiForegroundGate();ExecutorService worker=Executors.newSingleThreadExecutor();
        CountDownLatch started=new CountDownLatch(1);
        try{
            Future<Boolean> exchange=worker.submit(()->{started.countDown();gate.awaitReady(()->false,2000);return true;});
            assertTrue(started.await(1,TimeUnit.SECONDS));
            assertThrows(TimeoutException.class,()->exchange.get(50,TimeUnit.MILLISECONDS));
            gate.setForeground(true);assertTrue(exchange.get(1,TimeUnit.SECONDS));
        }finally{worker.shutdownNow();}
    }
    @Test public void cancellationAndDeadlineNeverPermitExchange()throws Exception {
        OpenAiForegroundGate gate=new OpenAiForegroundGate();
        assertThrows(InterruptedIOException.class,()->gate.awaitReady(()->true,1000));
        assertThrows(InterruptedIOException.class,()->gate.awaitReady(()->false,1));
        gate.setForeground(true);
        assertThrows(InterruptedIOException.class,()->gate.awaitReady(()->true,1000));
    }
}
