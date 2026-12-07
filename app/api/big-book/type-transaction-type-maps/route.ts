import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdminApi } from "@/lib/auth-api";
import { assertCsrfAndOrigin } from "@/lib/security/origin";
import { describeWriteError } from "@/lib/db/entity-writes";
import {
  bigBookTypeTransactionTypeMapCreateSchema,
  bigBookTypeTransactionTypeMapDeleteSchema,
  bigBookTypeTransactionTypeMapUpdateSchema
} from "@/lib/validation/big-book";

const ENTITY_LABEL = "Type → Transaction Type mapping";

export async function GET() {
  const authCheck = await requireAdminApi();
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("business_ledger_type_transaction_type_maps")
    .select(
      `
      id, entry_type_id, transaction_type_id, created_at, updated_at,
      business_ledger_types(code, name),
      business_ledger_transaction_types(code, name)
    `
    )
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const rows = (data ?? []).map((row) => {
    const type = Array.isArray(row.business_ledger_types)
      ? row.business_ledger_types[0]
      : row.business_ledger_types;
    const transactionType = Array.isArray(row.business_ledger_transaction_types)
      ? row.business_ledger_transaction_types[0]
      : row.business_ledger_transaction_types;
    return {
      id: row.id,
      entry_type_id: row.entry_type_id,
      transaction_type_id: row.transaction_type_id,
      created_at: row.created_at,
      updated_at: row.updated_at,
      type_code: type?.code ?? null,
      type_name: type?.name ?? null,
      transaction_type_code: transactionType?.code ?? null,
      transaction_type_name: transactionType?.name ?? null
    };
  });

  return NextResponse.json({ rows });
}

export async function POST(request: Request) {
  if (!(await assertCsrfAndOrigin(request))) {
    return NextResponse.json({ error: "Invalid request origin or CSRF token." }, { status: 403 });
  }

  const authCheck = await requireAdminApi();
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status });
  }

  const body = await request.json();
  const parsed = bigBookTypeTransactionTypeMapCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const supabase = await createClient();

  const { data: existingType } = await supabase
    .from("business_ledger_types")
    .select("id")
    .eq("id", parsed.data.entry_type_id)
    .maybeSingle();
  if (!existingType) {
    return NextResponse.json({ error: "Selected type was not found." }, { status: 400 });
  }

  const { data: existingTransactionType } = await supabase
    .from("business_ledger_transaction_types")
    .select("id")
    .eq("id", parsed.data.transaction_type_id)
    .maybeSingle();
  if (!existingTransactionType) {
    return NextResponse.json({ error: "Selected transaction type was not found." }, { status: 400 });
  }

  const { data: conflict } = await supabase
    .from("business_ledger_type_transaction_type_maps")
    .select("id")
    .eq("entry_type_id", parsed.data.entry_type_id)
    .eq("transaction_type_id", parsed.data.transaction_type_id)
    .maybeSingle();
  if (conflict) {
    return NextResponse.json(
      { error: "This Type is already mapped to that Transaction Type." },
      { status: 409 }
    );
  }

  const { data, error } = await supabase
    .from("business_ledger_type_transaction_type_maps")
    .insert({
      entry_type_id: parsed.data.entry_type_id,
      transaction_type_id: parsed.data.transaction_type_id
    })
    .select("id")
    .single();

  if (error) {
    return NextResponse.json({ error: describeWriteError(error, ENTITY_LABEL) }, { status: 400 });
  }

  return NextResponse.json({ id: data.id });
}

export async function PATCH(request: Request) {
  if (!(await assertCsrfAndOrigin(request))) {
    return NextResponse.json({ error: "Invalid request origin or CSRF token." }, { status: 403 });
  }

  const authCheck = await requireAdminApi();
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status });
  }

  const body = await request.json();
  const parsed = bigBookTypeTransactionTypeMapUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { id, ...payload } = parsed.data;
  if (Object.keys(payload).length === 0) {
    return NextResponse.json({ error: "No fields provided to update." }, { status: 400 });
  }

  const supabase = await createClient();

  const { data: current } = await supabase
    .from("business_ledger_type_transaction_type_maps")
    .select("entry_type_id, transaction_type_id")
    .eq("id", id)
    .maybeSingle();
  if (!current) {
    return NextResponse.json({ error: "Mapping was not found." }, { status: 404 });
  }

  const nextTypeId = payload.entry_type_id ?? current.entry_type_id;
  const nextTransactionTypeId = payload.transaction_type_id ?? current.transaction_type_id;
  const { data: conflict } = await supabase
    .from("business_ledger_type_transaction_type_maps")
    .select("id")
    .eq("entry_type_id", nextTypeId)
    .eq("transaction_type_id", nextTransactionTypeId)
    .neq("id", id)
    .maybeSingle();
  if (conflict) {
    return NextResponse.json(
      { error: "This Type is already mapped to that Transaction Type." },
      { status: 409 }
    );
  }

  const { error } = await supabase
    .from("business_ledger_type_transaction_type_maps")
    .update(payload)
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: describeWriteError(error, ENTITY_LABEL) }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!(await assertCsrfAndOrigin(request))) {
    return NextResponse.json({ error: "Invalid request origin or CSRF token." }, { status: 403 });
  }

  const authCheck = await requireAdminApi();
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status });
  }

  const body = await request.json();
  const parsed = bigBookTypeTransactionTypeMapDeleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("business_ledger_type_transaction_type_maps")
    .delete()
    .eq("id", parsed.data.id);

  if (error) {
    return NextResponse.json({ error: describeWriteError(error, ENTITY_LABEL) }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
