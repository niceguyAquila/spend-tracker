import {
  getBigBookActionBy,
  getBigBookActors,
  getBigBookActorPockets,
  getBigBookAllowedUsers,
  getBigBookInvoiceWallets,
  getBigBookLedgerTypeInvoiceProfiles,
  getBigBookLedgerTypes,
  getBigBookTransactionTypes,
  getBigBookTypeTransactionTypeMaps,
  getBigBookTypeVendorTypeMaps,
  getBigBookVendorTypes,
  getBigBookVendors
} from "@/lib/db/queries";
import { BigBookSettingsPanel } from "@/components/big-book-settings-panel";
import { PageHeader } from "@/components/ui/page-header";
import { SetupRequiredCard } from "@/components/ui/setup-required-card";
import type { BigBookTransactionType, BigBookTypeTransactionTypeMap } from "@/lib/types";

async function loadTransactionTypeSetup(): Promise<{
  transactionTypes: BigBookTransactionType[];
  typeTransactionTypeMaps: BigBookTypeTransactionTypeMap[];
  error: string | null;
}> {
  try {
    const [transactionTypes, typeTransactionTypeMaps] = await Promise.all([
      getBigBookTransactionTypes({ includeInactive: true }),
      getBigBookTypeTransactionTypeMaps()
    ]);
    return { transactionTypes, typeTransactionTypeMaps, error: null };
  } catch (error) {
    const errorText = error instanceof Error ? error.message : "Transaction Type tables are unavailable.";
    return { transactionTypes: [], typeTransactionTypeMaps: [], error: errorText };
  }
}

export default async function BigBookSettingsPage() {
  try {
    const [
      [
        types,
        vendorTypes,
        vendors,
        actionBy,
        pockets,
        actors,
        allowedUsers,
        typeVendorTypeMaps,
        wallets,
        typeInvoiceProfiles
      ],
      transactionTypeSetup
    ] = await Promise.all([
      Promise.all([
        getBigBookLedgerTypes({ includeInactive: true }),
        getBigBookVendorTypes({ includeInactive: true }),
        getBigBookVendors({ includeInactive: true }),
        getBigBookActionBy({ includeInactive: true }),
        getBigBookActorPockets({ includeInactive: true }),
        getBigBookActors(),
        getBigBookAllowedUsers(),
        getBigBookTypeVendorTypeMaps(),
        getBigBookInvoiceWallets({ includeInactive: true }),
        getBigBookLedgerTypeInvoiceProfiles()
      ]),
      loadTransactionTypeSetup()
    ]);

    return (
      <div className="space-y-6">
        <PageHeader
          title="Big Book Settings"
          description="Manage types, transaction types, type→transaction type mappings, invoice group PIC presets, type→vendor type mappings, vendor types, vendor names, Action By, actor pockets, invoice wallets, and global Actor A/B mapping."
        />
        <BigBookSettingsPanel
          initialTypes={types}
          initialVendorTypes={vendorTypes}
          initialVendors={vendors}
          initialActionBy={actionBy}
          initialPockets={pockets}
          initialActors={actors}
          allowedUsers={allowedUsers}
          initialTypeVendorTypeMaps={typeVendorTypeMaps}
          initialTransactionTypes={transactionTypeSetup.transactionTypes}
          initialTypeTransactionTypeMaps={transactionTypeSetup.typeTransactionTypeMaps}
          transactionTypeSetupError={transactionTypeSetup.error}
          initialWallets={wallets}
          initialTypeInvoiceProfiles={typeInvoiceProfiles}
        />
      </div>
    );
  } catch (error) {
    let errorText = "Unknown database error";
    if (error instanceof Error) {
      errorText = error.message;
    } else {
      try {
        errorText = JSON.stringify(error);
      } catch {
        errorText = "Unknown database error";
      }
    }

    return (
      <SetupRequiredCard
        title="Big Book setup required"
        message="The app cannot read Big Book tables yet. Apply SQL migrations in `supabase/migrations` and refresh."
        error={errorText}
      />
    );
  }
}
