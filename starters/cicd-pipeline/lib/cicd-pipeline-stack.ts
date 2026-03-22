import * as cdk from "aws-cdk-lib";
import * as pipelines from "aws-cdk-lib/pipelines";
import * as codecommit from "aws-cdk-lib/aws-codecommit";
import * as codebuild from "aws-cdk-lib/aws-codebuild";
import { Construct } from "constructs";
import { AppStage } from "./stages/app-stage";

export interface CicdPipelineStackProps extends cdk.StackProps {
  /**
   * GitHub connection ARN from AWS CodeStar Connections.
   * Create one at: https://console.aws.amazon.com/codesuite/settings/connections
   * Set via env var: GITHUB_CONNECTION_ARN
   */
  githubConnectionArn: string;
  /** GitHub owner/org, e.g. "myorg" */
  githubOwner: string;
  /** GitHub repository name, e.g. "my-app" */
  githubRepo: string;
  /** Branch to track, defaults to "main" */
  branch?: string;
}

export class CicdPipelineStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: CicdPipelineStackProps) {
    super(scope, id, props);

    const { githubConnectionArn, githubOwner, githubRepo, branch = "main" } =
      props;

    // ── Source ────────────────────────────────────────────────────────────────
    const source = pipelines.CodePipelineSource.connection(
      `${githubOwner}/${githubRepo}`,
      branch,
      { connectionArn: githubConnectionArn, triggerOnPush: true }
    );

    // ── Synth step ────────────────────────────────────────────────────────────
    const synth = new pipelines.ShellStep("Synth", {
      input: source,
      commands: [
        "npm ci",
        "npm run build",
        "npx cdk synth",
      ],
      primaryOutputDirectory: "cdk.out",
    });

    // ── Pipeline ──────────────────────────────────────────────────────────────
    const pipeline = new pipelines.CodePipeline(this, "Pipeline", {
      pipelineName: `${id}-pipeline`,
      synth,
      selfMutation: true, // Pipeline updates itself when pipeline code changes
      dockerEnabledForSynth: false,
      codeBuildDefaults: {
        buildEnvironment: {
          buildImage: codebuild.LinuxBuildImage.STANDARD_7_0,
          computeType: codebuild.ComputeType.SMALL,
        },
        partialBuildSpec: codebuild.BuildSpec.fromObject({
          version: "0.2",
          phases: {
            install: {
              "runtime-versions": { nodejs: "22" },
            },
          },
        }),
      },
    });

    // ── Stages ────────────────────────────────────────────────────────────────

    // Staging environment — deploys automatically on every push
    pipeline.addStage(
      new AppStage(this, "Staging", {
        env: {
          account: this.account,
          region: this.region,
        },
      })
    );

    // Production environment — requires manual approval
    pipeline.addStage(
      new AppStage(this, "Production", {
        env: {
          account: this.account,
          region: this.region,
        },
      }),
      {
        pre: [
          new pipelines.ManualApprovalStep("PromoteToProduction"),
        ],
        post: [
          // Smoke test after production deploy
          new pipelines.ShellStep("SmokeTest", {
            commands: [
              "echo 'Add your smoke tests here'",
              // e.g. "curl -f $API_URL/health"
            ],
          }),
        ],
      }
    );
  }
}
