import { NextResponse } from "next/server";
import { getReceipt } from "@/lib/receipts";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const receipt = await getReceipt(id);
  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found." }, { status: 404 });
  }
  const body =
    receipt.kind === "attested"
      ? {
          kind: receipt.kind,
          domain: receipt.domain,
          auditRef: receipt.auditRef,
          createdAt: receipt.createdAt,
          attestations: receipt.attestations,
        }
      : receipt;
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="zoneclasp-${receipt.id}.json"`,
    },
  });
}
