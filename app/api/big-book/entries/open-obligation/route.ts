import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth-api";
import { classifyOpenObligationForEdit } from "@/lib/big-book/obligation-edit";
import { getBigBookOpenObligationForEdit } from "@/lib/db/queries";
import { bigBookOpenObligationQuerySchema } from "@/lib/validation/big-book";

export async function GET(request: Request) {
  const authCheck = await requireAdminApi();
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status });
  }

  const { searchParams } = new URL(request.url);
  const parsed = bigBookOpenObligationQuerySchema.safeParse({
    id: searchParams.get("id") ?? "",
    kind: searchParams.get("kind") ?? ""
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const row = await getBigBookOpenObligationForEdit(parsed.data.id);
    const block = classifyOpenObligationForEdit(row, parsed.data.kind);
    if (block) {
      return NextResponse.json({ error: block.error, code: block.code }, { status: block.status });
    }
    return NextResponse.json({ entry: row });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load the open record.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
