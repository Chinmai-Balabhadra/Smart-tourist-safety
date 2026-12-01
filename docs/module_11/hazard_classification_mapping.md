# Hazard Classification Mapping

| Source Signal | Application `zone_category` | Application `severity` | `is_derived` | `is_historical` | Notes |
| --- | --- | --- | --- | --- | --- |
| CAP `Extreme` / `Severe` | `caution` | `high` | `false` | `false` | Weather alerts never classified as `restricted` |
| CAP `Moderate` (`Immediate` / `Expected`) | `caution` | `moderate` | `false` | `false` | Active weather/disaster warning |
| CAP `Moderate` (other) / `Minor` / `Unknown` | `advisory` | `moderate` / `low` | `false` | `false` | Informational official advisory |
| MHA ILP / PAP / RAP | `permit_required` | `low` | `true` | `false` | Explains nationality & permit rules; not physical danger |
| Legal prohibition / closure | `restricted` | `high` | `false` | `false` | Used only with authoritative prohibition |
| GSI Landslide Susceptibility | `caution` / `advisory` | `moderate` / `low` | `false` | `true` | Explicitly labeled historical susceptibility |
| MoRTH Blackspot `500 m` buffer | `caution` | `moderate` | `true` | `true` | Explicitly labeled derived analytical buffer |
