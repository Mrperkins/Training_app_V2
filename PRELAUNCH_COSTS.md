# Cloud Run before launch

The checked-in builds default to request-based CPU, zero minimum instances and a maximum of two per service and revision. Cold starts are expected. A scaling limit does not cap spend. Repeated requests, monitoring and scheduled work can keep a service active.

Both cloudbuild.yaml and deploy/gcp/cloudbuild.yaml use these defaults. Successful promotion removes only the current candidate tag. Inspect older tags and failed builds separately. A failed cleanup after promotion means traffic may already have moved. Verify traffic before retrying a build.

In-process timers for alerts, readiness and billing can stall with request billing. Use prelaunch mode only when background processing can pause. Before serving users who depend on timers, set Cloud Build substitutions _RUN_MIN=1, _RUN_MAX=10 and _RUN_CPU=instance together. Confirm timer execution and idempotency across replicas. For Terraform the existing prod.tfvars.example sets 1 and 10. Positive minimums enable continuous CPU in this module. Keep the revision floor at zero in Cloud Build so tags do not each reserve warm capacity.

## Verify before and after rollout

1. Confirm the target project, region, service and trigger source. Review trigger substitutions, existing tfvars and service-level overrides. Keep a record of current traffic, tags and scaling. Review a Terraform plan for unrelated replacements before applying anything.
2. Use the normal reviewed deployment process only when ready. Check service and revision scaling, CPU billing, traffic and tagged revisions. A Terraform revision limit alone does not clear existing service-level settings. Older revisions may still reserve capacity.
3. Test a cold request and then leave the service idle. Verify instance count falls to zero in Monitoring. Compare daily costs by project, service and SKU after reporting catches up.
4. Inspect Cloud SQL, VPC connectors, retained images, storage and build activity separately. No database, network, trigger, budget or billing account changes are included. Review spend caps for eligible services in Cloud Billing.

To roll back, restore the previous build settings and traffic and verify service-level scaling separately. Moving traffic alone does not restore service-level settings.
