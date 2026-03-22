# cdkapp-starters

Production-ready AWS CDK starters for [cdkapp.com](https://www.cdkapp.com).

Browse and scaffold any starter with:

```bash
npx cdk-starter create
```

## Available starters

| Name | Title | Difficulty | Tags |
|---|---|---|---|
| `serverless-api` | Serverless REST API | beginner | serverless, api, lambda, dynamodb |
| `vpc-network` | VPC Network Foundation | intermediate | networking, vpc, security |
| `full-stack-webapp` | Full-Stack Web App | intermediate | full-stack, cloudfront, cognito, aurora |
| `ecs-fargate-service` | ECS Fargate Service | intermediate | containers, ecs, fargate, alb |
| `event-driven-pipeline` | Event-Driven Pipeline | beginner | serverless, eventbridge, sqs, messaging |
| `data-lake` | Data Lake Starter | advanced | data, s3, glue, athena, analytics |

## Adding a starter

1. Create `starters/<name>/` with your CDK app
2. Add `starters/<name>/cdkapp.json` (see schema below)
3. Add `starters/<name>/README.md`
4. Run `node scripts/build-index.js` to regenerate `index.json`
5. Open a PR

### cdkapp.json schema

```json
{
  "name": "my-starter",
  "title": "Human Readable Title",
  "description": "A short description shown on the website and in the CLI.",
  "tags": ["tag1", "tag2"],
  "author": "your-github-username",
  "difficulty": "beginner"
}
```

`difficulty` must be one of: `beginner`, `intermediate`, `advanced`.

## How the website uses this repo

The [cdkapp.com](https://www.cdkapp.com) website fetches `index.json` from this repo at Astro build time (using the raw GitHub URL — no API auth needed). Each starter's `README.md` is also fetched and rendered on the detail page.
