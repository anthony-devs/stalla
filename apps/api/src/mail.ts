import { config } from "./config";

/**
 * Sends email through Resend when RESEND_API_KEY is set. Without it the message is
 * logged, so local development works and nothing is silently dropped.
 */
export async function sendMail(to: string, subject: string, text: string): Promise<{ sent: boolean }> {
  if (!config.resendKey) {
    console.log(JSON.stringify({ severity: "INFO", message: "mail (not sent, no RESEND_API_KEY)", to, subject, text }));
    return { sent: false };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${config.resendKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from: config.mailFrom, to, subject, text }),
  });
  if (!res.ok) {
    console.error(JSON.stringify({ severity: "ERROR", message: "mail failed", status: res.status, to }));
    return { sent: false };
  }
  return { sent: true };
}
