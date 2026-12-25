#!/bin/sh
# One-shot MinIO provisioning (research R8, FR-020), run by the `minio-init` container.
# Idempotent: safe on every `docker compose up`.
#   1. bucket `voice-recordings` (MINIO_BUCKET)
#   2. lifecycle rule: objects expire after 30 days (privacy, constitution Principle VIII)
#   3. service account for conversation-svc limited to that bucket (no root credentials in apps)
set -eu

BUCKET="${MINIO_BUCKET:-voice-recordings}"
POLICY="${BUCKET}-rw"
TMP="$(mktemp -d)"

mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null

mc mb --ignore-existing "local/${BUCKET}"

# `ilm import` replaces the whole lifecycle configuration, so re-running never duplicates rules.
cat >"${TMP}/lifecycle.json" <<EOF
{"Rules":[{"ID":"expire-after-30-days","Status":"Enabled","Filter":{"Prefix":""},"Expiration":{"Days":30}}]}
EOF
mc ilm import "local/${BUCKET}" <"${TMP}/lifecycle.json"

cat >"${TMP}/policy.json" <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:GetBucketLocation", "s3:ListBucket"],
      "Resource": ["arn:aws:s3:::${BUCKET}"] },
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": ["arn:aws:s3:::${BUCKET}/*"] }
  ]
}
EOF
mc admin policy create local "${POLICY}" "${TMP}/policy.json" >/dev/null
mc admin user add local "$MINIO_ACCESS_KEY" "$MINIO_SECRET_KEY" >/dev/null
# Attaching an already attached policy is reported as an error by mc; treat it as done.
mc admin policy attach local "${POLICY}" --user "$MINIO_ACCESS_KEY" >/dev/null 2>&1 \
  || echo "policy ${POLICY} already attached to ${MINIO_ACCESS_KEY}"

rm -rf "${TMP}"
echo "MinIO ready: bucket ${BUCKET}, objects expire after 30 days, user ${MINIO_ACCESS_KEY}"
mc ilm rule ls "local/${BUCKET}"
