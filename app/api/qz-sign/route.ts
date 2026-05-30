import { createSign } from "crypto";

export const runtime = "nodejs";

function decodeBase64(value: string) {
  return Buffer.from(value, "base64").toString("utf-8");
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const payload = String(body?.request || "");

    if (!payload) {
      return new Response("Missing request payload", {
        status: 400,
      });
    }

    const privateKey =
      process.env.QZ_PRIVATE_KEY ||
      (process.env.QZ_PRIVATE_KEY_BASE64
        ? decodeBase64(process.env.QZ_PRIVATE_KEY_BASE64)
        : "");

    if (!privateKey.trim()) {
      return new Response("QZ private key not configured", {
        status: 500,
      });
    }

    const signer = createSign("RSA-SHA512");
    signer.update(payload, "utf8");
    signer.end();

    const signature = signer.sign(privateKey, "base64");

    return new Response(signature, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("QZ signing error:", error);

    return new Response("QZ signing error", {
      status: 500,
    });
  }
}
