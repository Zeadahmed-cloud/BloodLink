# BloodLink Egypt OSM Hospital Dataset

This workflow creates a small CSV from a Geofabrik Egypt OpenStreetMap PBF. It is a manual, offline preparation/import process; the script does not connect to Supabase. The live search stays behind the authenticated `nearby-hospitals` Edge Function and a patient-only database RPC.

## Tools and resource planning

- The Egypt PBF is listed at 170 MB (178,836,001 bytes) in the current Geofabrik snapshot, dated through 2026-10-18T20:25:06Z; it updates regularly, so check the size and timestamp when downloading.
- The importer requires Python 3.10+ and PyOsmium in a dedicated virtual environment. Neither PyOsmium nor an OSM processing utility was installed or available in this workspace. The script has only been syntax-checked here; no PBF has been processed.
- It uses PyOsmium's disk-backed `sparse_file_array` node-location index so ways and multipolygon relations can be reconstructed without keeping every node location in RAM. Allow at least 2 GiB free (the script enforces that minimum); 4 GiB free and 16 GiB RAM are recommended for headroom. The actual node index and runtime depend on the dated extract and may take several minutes.
- The resulting CSV should be much smaller than the PBF. A rough planning estimate is 1–10 MB, not a measured Egypt record count. The script reports the exact output bytes/count after processing. Supabase Dashboard CSV import has a 100 MB limit; if the filtered output exceeds it, stop and plan a reviewed `COPY` import rather than using the Data API.

## Local preparation (not run by Codex)

1. Download `egypt-latest.osm.pbf` from [Geofabrik Egypt](https://download.geofabrik.de/africa/egypt.html). Keep the dated file and note its exact snapshot timestamp. Do not use an Overpass endpoint.
2. In Windows CMD, from the project directory, create and activate a local environment, then install PyOsmium into that environment only:

   ```cmd
   py -3 -m venv .venv-osm
   .venv-osm\Scripts\activate.bat
   python -m pip install --upgrade pip
   python -m pip install osmium
   ```

   If `py` is not installed, use an installed Python 3.10+ interpreter to create the virtual environment. These commands were not run here.
3. Run the local processor. It reads and records the PBF replication timestamp automatically. If the PBF lacks one, pass the exact timestamp shown on the downloaded Geofabrik file page:

   ```cmd
   python scripts\import_osm_hospitals.py --input C:\data\egypt-latest.osm.pbf --csv C:\data\osm_hospital_import.csv
   ```

   If the PBF has no replication timestamp, add `--snapshot-at 2026-10-18T20:25:06Z` using the exact date for that downloaded file; do not reuse the example timestamp for a different extract. The script keeps only `amenity=hospital` or `healthcare=hospital`, supports nodes and closed-way/multipolygon areas, uses a point inside polygon geometry for a map coordinate, skips invalid geometries and open ways without a defensible point, and preserves a limited tag set. OSM identity is `(element type, element ID)`; it does not fuzzy-merge separate OSM objects. Unnamed facilities remain unnamed in the data and receive only a generic UI label.
4. Review the generated `*_report.json`: source date, total/type counts, unnamed/missing-contact counts, skipped geometry counts, sample coordinates, and CSV bytes. Stop if the count is zero, samples look out of Egypt, or the snapshot date is uncertain. The script also writes `*_apply_snapshot.sql`; it contains only the batch UUID and is not executed automatically.

## Manual Supabase deployment sequence

Perform each step separately and review the result before starting the next remote change.

1. **Check PostGIS.** In Supabase Dashboard → Database → Extensions, inspect `postgis`. If disabled, enable it in the `extensions` schema and verify it is installed there. The new migration intentionally does not activate or relocate extensions. The checked-in migrations do not enable PostGIS; live state has not been queried.
2. **Review and apply the migration.** Review `supabase/migrations/20261019000400_osm_hospital_discovery.sql` against the live schema, then apply it through the project's approved migration process/SQL Editor. It creates only the separate OSM, staging, and dataset-state tables plus narrowly scoped functions. It does not touch BloodLink partner, patient, request, inventory, or notification rows.
3. **Prepare the filtered file locally.** Complete the local steps above and review the report before uploading anything.
4. **Import the CSV to staging.** In Supabase Dashboard → Table Editor → `public.osm_hospital_import_staging` → Insert → Import data from CSV, import the generated CSV. Do not import it into `hospitals`. The staging table has no application-role grants and RLS has no client policies. If Dashboard import cannot write with its administrative context, stop; do not grant write access to `authenticated`/`anon` or use the mobile API. A separately approved direct database `\copy` workflow with a local PostgreSQL client is the fallback.
5. **Apply the snapshot.** Open the generated `*_apply_snapshot.sql`, confirm its UUID matches the CSV report, and run that single statement in SQL Editor. The owner-only function checks that all expected rows and consistent snapshot metadata arrived, then atomically replaces only `public.osm_hospitals`, updates the dataset timestamp/count, and clears that snapshot's staging rows. Concurrent snapshot applications are serialized. Any error rolls back the replacement. Do not run the statement if the counts do not match.
6. **Update the Edge Function.** Supabase Dashboard → Edge Functions → existing `nearby-hospitals` → Code: replace the function with `supabase/functions/nearby-hospitals/index.ts`, review the diff, then deploy that existing function. Keep JWT verification enabled and preserve the existing project/function identity.
7. **Test a real Patient account on Android.** Open Nearby Hospitals, allow foreground location, test 5 km and 10 km, refresh, select markers/cards, search Arabic and English names, and open directions/call when details exist. Confirm the snapshot date and OSM disclaimer/attribution. Confirm approved active BloodLink partners remain present if external results are empty or the RPC fails. Confirm OSM-only cards never show “Create blood request”; only the separately listed approved partner rows may use the existing request flow.

## Rollback

- Before replacing the Edge Function, save the currently deployed Dashboard source. To roll back the API, restore that saved source and redeploy the same function. This returns external discovery to its previous behavior; the previous public Overpass failure may recur.
- If an import/apply fails, the database function transaction leaves the prior OSM snapshot in place. A failed/partial staging upload is isolated to the staging table and can be cleared only after verifying the batch ID. Do not clear unrelated batches blindly.
- Keep each successful CSV, report, and matching apply SQL as a dated local snapshot. If a later imported snapshot is bad, re-import the previous CSV into staging and run its matching apply SQL; the stable batch UUID and expected row count are embedded in that CSV. To remove only a known abandoned staging batch, use `delete from public.osm_hospital_import_staging where snapshot_id = '<verified-batch-uuid>'::uuid;` in SQL Editor. Never target `public.hospitals` or any BloodLink workflow table for an OSM rollback.
- If the deployed RPC/migration is incompatible, first restore the saved Edge Function. Leave the new OSM tables and dataset intact while investigating; dropping them would delete imported data and needs a separate explicit approval. PostGIS can remain enabled without affecting existing BloodLink workflows.

## Data attribution

The map and OSM hospital records are attributed as `© OpenStreetMap contributors` with a link to [openstreetmap.org/copyright](https://www.openstreetmap.org/copyright). OpenStreetMap data is under ODbL; review the ODbL attribution and database obligations before redistributing the filtered dataset or a derived database. Keep the generated source/date/report with any distributed extract.
