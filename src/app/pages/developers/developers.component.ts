import { Component } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

/**
 * Developers page: how to call the Integration API v1, verify webhook signatures, and
 * the interactive reference (Swagger UI over GET /api/v1/openapi).
 */
@Component({
  selector: 'ngx-developers',
  templateUrl: './developers.component.html',
  styleUrls: ['./developers.component.scss'],
})
export class DevelopersComponent {
  origin = window.location.origin;
  specUrl = `${window.location.origin}/api/v1/openapi`;
  docsUrl: SafeResourceUrl;
  tab: 'php' | 'python' | 'node' = 'php';

  readonly listShape = '{"data": [...], "next_cursor": "..."}';
  readonly errorShape = '{"error": {"code": 403, "type": "insufficient_scope", "message": "...", "request_id": "..."}}';

  readonly curlMe = `curl -H "X-API-Key: ictp_your_key" ${window.location.origin}/api/v1/me`;

  readonly curlCalls =
`curl -H "X-API-Key: ictp_your_key" \\
  "${window.location.origin}/api/v1/calls?start_from=2026-12-01&limit=100"`;

  readonly curlPayment =
`curl -X POST -H "X-API-Key: ictp_your_key" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: invoice-1042" \\
  -d '{"customer_id":"152","amount":"50.00","type":"card"}' \\
  ${window.location.origin}/api/v1/payments`;

  readonly verify = {
    php:
`$secret = 'whsec_...';
$body   = file_get_contents('php://input');
preg_match('/t=(\\d+),v1=([0-9a-f]+)/', $_SERVER['HTTP_X_ICTPBX_SIGNATURE'] ?? '', $m);
$expected = hash_hmac('sha256', $m[1] . '.' . $body, $secret);
if (!$m || !hash_equals($expected, $m[2]) || abs(time() - (int)$m[1]) > 300) {
  http_response_code(400); exit;
}
$event = json_decode($body, true);   // deduplicate on $event['id']`,
    python:
`import hmac, hashlib, time

def verify(raw_body: bytes, header: str, secret: str) -> bool:
    parts = dict(p.split('=', 1) for p in header.split(','))
    expected = hmac.new(secret.encode(), f"{parts['t']}.".encode() + raw_body,
                        hashlib.sha256).hexdigest()
    return (hmac.compare_digest(expected, parts['v1'])
            and abs(time.time() - int(parts['t'])) <= 300)`,
    node:
`const crypto = require('crypto');

function verify(rawBody, header, secret) {
  const parts = Object.fromEntries(header.split(',').map(p => p.split('=')));
  const expected = crypto.createHmac('sha256', secret)
    .update(parts.t + '.' + rawBody).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1))
    && Math.abs(Date.now() / 1000 - Number(parts.t)) <= 300;
}`,
  };

  constructor(sanitizer: DomSanitizer) {
    this.docsUrl = sanitizer.bypassSecurityTrustResourceUrl('assets/api-docs/index.html');
  }
}
