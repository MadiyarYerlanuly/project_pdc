# Forensic Evidence Dump Samples (On-Site DFIR)

Ready-to-use digital forensics dump artifacts for live demonstration in **Cluster Overview -> Recovery Job -> Hash / Dump -> Load .hash dump...**:

| File | Real-World DFIR Scenario | Subject | Length (`L`) | Expected Plaintext |
| :--- | :--- | :--- | :---: | :---: |
| `c2_panel_dump.hash` | Compromised Botnet C2 SQLite `user:hash` leak | `c2_admin` | `5` | `pdc26` |
| `webshell_backdoor.hash` | Hardcoded SHA-256 gate extracted from PHP webshell | `backdoor_key` | `6` | `root26` |
| `db_incident_leak.sql` | Exported PostgreSQL row during air-gapped incident audit | `svc_backup` | `6` | `sec901` |
