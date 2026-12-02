package dev.owlbot.brain;

import java.io.InterruptedIOException;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/** Android can deny background networking while the OAuth browser is in front. */
final class OpenAiForegroundGate {
    private boolean foreground;
    synchronized void setForeground(boolean value) { foreground=value;notifyAll(); }
    synchronized void awaitReady(BooleanSupplier cancelled,long timeoutMs)throws Exception {
        long deadline=System.nanoTime()+TimeUnit.MILLISECONDS.toNanos(timeoutMs);
        while(!foreground) {
            if(cancelled.getAsBoolean())throw new InterruptedIOException("Sign-in cancelled");
            long left=TimeUnit.NANOSECONDS.toMillis(deadline-System.nanoTime());
            if(left<=0)throw new InterruptedIOException("Return to OwlBot to finish connecting. Then try Continue with ChatGPT again.");
            wait(Math.min(left,250));
        }
        if(cancelled.getAsBoolean())throw new InterruptedIOException("Sign-in cancelled");
    }
}
