# App Store Connect, read-only check

Command: `node ~/Documents/startup/ei-verify-tools/asc-readonly.mjs` (GET requests only). Run on 2026-12-02 during run `20261202-1617`. Nothing was created or changed.

## Output

```
app 6835261399 | Golden Parachute | io.github.rajanchavada.goldenparachute | sku goldenparachute-ios
   iap io.github.rajanchavada.goldenparachute.scandalpack | NON_CONSUMABLE | WAITING_FOR_REVIEW
   iap io.github.rajanchavada.goldenparachute.blackcard | NON_CONSUMABLE | WAITING_FOR_REVIEW
   iap io.github.rajanchavada.goldenparachute.fullpass | NON_CONSUMABLE | APPROVED
   iap io.github.rajanchavada.goldenparachute.vaultqol | NON_CONSUMABLE | WAITING_FOR_REVIEW
   iap io.github.rajanchavada.goldenparachute.penthouse | NON_CONSUMABLE | WAITING_FOR_REVIEW
app 6836833451 | ELP Ready: English Test Prep | io.github.rajanchavada.elppracticetest | sku elppracticetest
   iap io.github.rajanchavada.elppracticetest.pass | NON_CONSUMABLE | APPROVED
bundle ids: io.github.rajanchavada.elppracticetest, io.github.rajanchavada.goldenparachute
externinsider registered: false
```

## What it means for this build

- The bundle id `io.github.rajanchavada.externinsider` is not registered.
- There is no Extern Insider app record and no in-app purchase product.
- `APPLE_APP_ID` stays empty until the owner creates the app record.
- The app builds for the simulator only. The StoreKit configuration file `ios/Products.storekit` stands in for the real product in tests.
- The owner-only steps are listed in `docs/product/BUILD.md` and in the final report.
