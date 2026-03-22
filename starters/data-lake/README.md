# Data Lake Starter

S3-based data lake with raw, processed, and curated storage zones, Glue data catalog with daily crawler, Athena WorkGroup, and a Kinesis Firehose ingestion pipeline.

## Ingest data

```bash
aws kinesis put-record \
  --stream-name <IngestStreamName> \
  --data '$(echo -n "{\"userId\":\"123\",\"event\":\"page_view\"}" | base64)' \
  --partition-key user123
```

## Query with Athena

1. Run the Glue crawler to populate the catalog
2. Open Athena in the console and select the `GlueDatabaseName` output
3. Query the raw zone: `SELECT * FROM raw_events LIMIT 10;`

## Zones

| Zone | Bucket | Purpose |
|---|---|---|
| Raw | `*-raw` | Landing — immutable original data |
| Processed | `*-processed` | Cleaned, validated, partitioned |
| Curated | `*-curated` | Business-ready aggregates |

## Prerequisites

- Node.js ≥ 20
- AWS CLI configured (`aws configure`)
- CDK bootstrapped (`npx cdk bootstrap`)

## Deploy

```bash
npm install
npx cdk diff
npx cdk deploy
```

## Tear down

```bash
npx cdk destroy
```
