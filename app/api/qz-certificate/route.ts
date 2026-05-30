export const runtime = "nodejs";

function decodeBase64(value: string) {
  return Buffer.from(value, "base64").toString("utf-8");
}

export async function GET() {
  const certificate =
    process.env.QZ_CERTIFICATE ||
    (process.env.QZ_CERTIFICATE_BASE64
      ? decodeBase64(process.env.QZ_CERTIFICATE_BASE64)
      : "");

  if (!certificate.trim()) {
    return new Response("QZ certificate not configured", {
      status: 500,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  }

  return new Response(certificate, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
