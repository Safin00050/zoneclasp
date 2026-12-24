import { NextResponse } from "next/server";
import { driftAgainst } from "@/lib/drift";
import { getReceipt, listDomainReceipts } from "@/lib/receipts";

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
  const history = await listDomainReceipts(receipt.domain);
  return NextResponse.json({
    receipt,
    drift: driftAgainst(receipt, history),
  });
}
