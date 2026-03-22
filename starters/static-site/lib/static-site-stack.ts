import * as cdk from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as route53Targets from "aws-cdk-lib/aws-route53-targets";
import { Construct } from "constructs";

export interface StaticSiteStackProps extends cdk.StackProps {
  /**
   * Custom domain name, e.g. "www.example.com".
   * If not provided the CloudFront *.cloudfront.net domain is used.
   */
  domainName?: string;
  /**
   * Route53 hosted zone domain that contains domainName.
   * Required when domainName is set.
   */
  hostedZoneDomain?: string;
}

export class StaticSiteStack extends cdk.Stack {
  public readonly distributionUrl: string;

  constructor(scope: Construct, id: string, props: StaticSiteStackProps = {}) {
    super(scope, id, props);

    const { domainName, hostedZoneDomain } = props;
    const useCustomDomain = !!(domainName && hostedZoneDomain);

    // ── Origin bucket ─────────────────────────────────────────────────────────
    const siteBucket = new s3.Bucket(this, "SiteBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: false,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // ── ACM certificate (us-east-1 required for CloudFront) ───────────────────
    let certificate: acm.ICertificate | undefined;
    let hostedZone: route53.IHostedZone | undefined;

    if (useCustomDomain) {
      hostedZone = route53.HostedZone.fromLookup(this, "Zone", {
        domainName: hostedZoneDomain!,
      });

      certificate = new acm.Certificate(this, "Certificate", {
        domainName: domainName!,
        validation: acm.CertificateValidation.fromDns(hostedZone),
      });
    }

    // ── CloudFront distribution ───────────────────────────────────────────────
    const responseHeadersPolicy = new cloudfront.ResponseHeadersPolicy(
      this,
      "SecurityHeaders",
      {
        securityHeadersBehavior: {
          contentTypeOptions: { override: true },
          frameOptions: {
            frameOption: cloudfront.HeadersFrameOption.DENY,
            override: true,
          },
          referrerPolicy: {
            referrerPolicy:
              cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
            override: true,
          },
          strictTransportSecurity: {
            accessControlMaxAge: cdk.Duration.days(365),
            includeSubdomains: true,
            preload: true,
            override: true,
          },
          xssProtection: { protection: true, modeBlock: true, override: true },
        },
      }
    );

    const distribution = new cloudfront.Distribution(this, "Distribution", {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(siteBucket),
        viewerProtocolPolicy:
          cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        compress: true,
        responseHeadersPolicy,
      },
      defaultRootObject: "index.html",
      errorResponses: [
        // SPA fallback — redirect 403/404 to index.html
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: "/index.html",
          ttl: cdk.Duration.seconds(10),
        },
        {
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: "/index.html",
          ttl: cdk.Duration.seconds(10),
        },
      ],
      domainNames: useCustomDomain ? [domainName!] : undefined,
      certificate,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      minimumProtocolVersion:
        cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
    });

    // ── Route53 alias ─────────────────────────────────────────────────────────
    if (useCustomDomain && hostedZone) {
      new route53.ARecord(this, "Alias", {
        zone: hostedZone,
        recordName: domainName,
        target: route53.RecordTarget.fromAlias(
          new route53Targets.CloudFrontTarget(distribution)
        ),
      });
    }

    // ── Deploy sample site ────────────────────────────────────────────────────
    new s3deploy.BucketDeployment(this, "DeploySite", {
      sources: [s3deploy.Source.asset("./site")],
      destinationBucket: siteBucket,
      distribution,
      distributionPaths: ["/*"],
    });

    this.distributionUrl = useCustomDomain
      ? `https://${domainName}`
      : `https://${distribution.distributionDomainName}`;

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "SiteUrl", {
      value: this.distributionUrl,
      description: "Site URL",
    });

    new cdk.CfnOutput(this, "DistributionId", {
      value: distribution.distributionId,
      description: "CloudFront Distribution ID (for cache invalidation)",
    });

    new cdk.CfnOutput(this, "BucketName", {
      value: siteBucket.bucketName,
      description: "S3 bucket name",
    });
  }
}
