# PhishGuard Live: Contracts (v1)

Changes to this file or to anything in `shared/` need a PR approved by both people.
Bump the version below on any change that alters model input, scores or messages.

**Contract version:** 1

## 1. Scores
- Every score is a float from 0 to 1 (higher means riskier).
- Thresholds live only in `shared/config.json`. No hardcoded thresholds in code.

## 2. URL Canonicalization (both sides must do this first)
1. Trim whitespace. If no scheme, assume `http://`.
2. Drop the fragment (`#...`).
3. Lowercase the scheme and host. Convert internationalized hosts to punycode (`xn--`).
4. Remove default ports (80 for http, 443 for https).
5. Keep the path and query exactly as typed.
6. For host features, strip one leading `www.` from the host.
7. Registrable domain comes from a public-suffix list. Both sides use the same snapshot
   (decision: _B picks the library and snapshot; A uses the equivalent JS library_).

## 3. URL Feature Vector (fixed order, 20 features)
Source of truth for names and order: `shared/feature_list.json`.

| # | Name | Definition |
|---|---|---|
| 0 | url_length | Characters in the canonical URL |
| 1 | host_length | Characters in the host (after www strip) |
| 2 | path_length | Characters in the path |
| 3 | query_length | Characters in the query (without `?`) |
| 4 | num_dots_host | Count of `.` in the host |
| 5 | num_hyphens_host | Count of `-` in the host |
| 6 | digit_ratio_host | Digits in host divided by host_length |
| 7 | subdomain_depth | Number of labels left of the registrable domain |
| 8 | has_ip_host | 1 if the host is an IPv4/IPv6 address, else 0 |
| 9 | has_at_symbol | 1 if `@` appears in the authority part, else 0 |
| 10 | is_https | 1 if the scheme is https |
| 11 | has_punycode | 1 if any host label starts with `xn--` |
| 12 | host_entropy | Shannon entropy (base 2) of host characters |
| 13 | suspicious_tld | 1 if the TLD is in `lists/suspicious_tlds.json` |
| 14 | brand_in_nonbrand_domain | 1 if a brand keyword from `lists/brands.json` is in the host but the registrable domain is not an official domain of that brand |
| 15 | suspicious_keyword_count | Count of keywords from `lists/keywords.json` found in host + path |
| 16 | path_depth | Number of non-empty path segments |
| 17 | num_query_params | Number of `key=value` pairs in the query |
| 18 | has_nonstandard_port | 1 if a port remains after canonicalization |
| 19 | num_percent_encodings | Count of `%XX` sequences in the URL |

Parity tolerance: integer features must match exactly; float features within 1e-4.

## 4. Model Contract
- Input: `features`, float32, shape `[1, 20]`, in the order above.
- Output: `score`, float32, shape `[1, 1]`, phishing probability 0 to 1.
- Any scaling is baked into the exported ONNX file (no separate scaler files).
- Files: `url_model.onnx`, `blocklist.bin`, plus `model_card.md` (metrics, dataset, date).

## 5. Reason Codes
| Code | Raised when |
|---|---|
| KNOWN_PHISHING | Host or registrable domain found in the Bloom filter blocklist |
| URL_MODEL_HIGH | URL model score at or above the warn threshold |
| NEW_DOMAIN_LOOKALIKE | Lookalike of a known brand domain |
| PUNYCODE_HOMOGLYPH | `has_punycode` = 1 and the decoded host resembles a brand |
| BRAND_DOMAIN_MISMATCH | Page or URL claims a brand but the domain is not official |
| SUSPICIOUS_TLD | `suspicious_tld` = 1 |
| IP_HOST | `has_ip_host` = 1 |
| AT_SYMBOL_TRICK | `has_at_symbol` = 1 |
| PASSWORD_FIELD_CROSS_ORIGIN | Password form submits to a different origin |
| HIDDEN_IFRAME | Hidden or zero-size iframe found |
| INSECURE_LOGIN | Login form on a non-HTTPS page |

Each code has a plain-language message in `shared/reason_messages.json` (B, week 4).

## 6. Message Format
```ts
type ReasonCode = string; // from the table above
type Verdict = 'allow' | 'warn' | 'block';

interface SignalMessage {
  type: 'URL_VERDICT' | 'PAGE_VERDICT' | 'BRAND_VERDICT' | 'COMBINED_VERDICT'
      | 'VOICE_VERDICT'; // VOICE_VERDICT reserved for the later voice phase
  version: 1;
  score: number;          // 0 to 1
  verdict: Verdict;
  reasons: ReasonCode[];
  url?: string;
  latencyMs?: number;
  timestamp: number;      // Date.now()
}
```

## 7. Bloom Filter (`blocklist.bin`)
- Entries: canonical host (after www strip) of each blocklisted URL.
- Hash: MurmurHash3 x86 32-bit, double hashing `h_i = (h1 + i * h2) mod m`
  (`h1` = seed 0, `h2` = seed 1).
- Target false-positive rate: 0.1 percent.
- File layout, little endian: magic `PGBF` (4 bytes), version (u8), k (u8),
  reserved (u16), m in bits (u32), n entries (u32), then the bit array.
- Both sides must give identical answers for the 20 test URLs.

## 8. Test Targets (proposed, B confirms)
| Metric | Target |
|---|---|
| URL verdict latency | under 20 ms median |
| Page scan latency | under 150 ms |
| Recall on held-out phishing URLs | at least 90 percent |
| False-positive rate on benign URLs | at most 1 percent |
| False positives on Tranco top 100 | 0 |
| Parity test (20 URLs) | all features and scores match |

## 9. Shared Test Set
`shared/test_urls.csv` (20 URLs). B generates `shared/expected_features.json` from
Python in week 2, and A's TypeScript test must reproduce it. These URLs are only
parsed as strings, never visited.

## 10. Reserved for Later (Voice Phase)
`voice` block in `config.json` and the `VOICE_VERDICT` message type exist but are unused.