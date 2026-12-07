//! QA 미리보기 배포 상태 — 에픽 `config.env` 의 `QA_PREVIEW_URL`(PR 미리보기 제어 서버, 예: control.preview)의
//! 목록 조각 `/previews/rows` 를 읽어 그 에픽의 슬롯을 찾는다. 제어 서버는 로그인 뒤에만 열리므로 키체인의
//! generic password(서비스 = 제어 서버 호스트)로 `POST /login` 해 세션 쿠키를 들고 다니고, 401·로그인 화면으로
//! 돌려보내면 한 번 다시 로그인한다. 제어 서버에는 JSON API 가 없어서 화면이 5초마다 다시 받는 HTML 조각을 파싱한다.
//!
//! 요청은 `/usr/bin/curl` 로 보낸다. 제어 서버는 사내망 주소인데, launchd 로 띄운 이 바이너리(서명 없음)의 직접
//! 연결은 macOS 로컬 네트워크 권한에 막히고 시스템 바이너리인 curl 은 막히지 않는다. 비밀번호·쿠키는 인자가 아니라
//! stdin 설정(`-K -`)으로 넘겨 프로세스 목록에 드러나지 않게 한다.
use crate::{core::*, sessions::rx};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    io::Write,
    process::{Command, Stdio},
    sync::{Mutex, OnceLock},
};

const ROWS_TTL: f64 = 15.;
const ERR_TTL: f64 = 60.;
const LOG_LINES: usize = 12;

/// curl 설정 파일의 따옴표 값.
fn q(v: &str) -> String {
    format!(
        "\"{}\"",
        v.replace('\\', "\\\\")
            .replace('"', "\\\"")
            .replace('\n', "")
    )
}

/// curl 한 번 — 리다이렉트는 따르지 않는다. → (HTTP 상태, 응답 헤더, 본문)
fn curl(cfg: &str) -> Result<(u16, String, String)> {
    let mut child = Command::new("/usr/bin/curl")
        .args(["-sS", "-D", "-", "-K", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("curl: {e}"))?;
    child
        .stdin
        .take()
        .ok_or("curl: stdin")?
        .write_all(format!("max-time = 10\n{cfg}").as_bytes())
        .map_err(|e| format!("curl: {e}"))?;
    let out = child.wait_with_output().map_err(|e| format!("curl: {e}"))?;
    if !out.status.success() {
        return Err(short(String::from_utf8_lossy(&out.stderr).trim(), 300));
    }
    let raw = String::from_utf8_lossy(&out.stdout).into_owned();
    let (head, body) = raw.split_once("\r\n\r\n").unwrap_or((&raw, ""));
    let status = head
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);
    Ok((status, head.to_owned(), body.to_owned()))
}

fn host(base: &str) -> &str {
    base.split("://")
        .nth(1)
        .unwrap_or(base)
        .split('/')
        .next()
        .unwrap_or("")
}

/// (계정, 비밀번호) — 키체인 generic password, 서비스 이름 = 제어 서버 호스트.
fn credentials(base: &str) -> Result<(String, String)> {
    let h = host(base);
    let attrs =
        command("security", &["find-generic-password", "-s", h], None, 10).map_err(|_| {
            format!("키체인에 {h} 계정 없음 (security add-generic-password -s {h} -a <아이디> -w)")
        })?;
    let acct = rx(r#""acct"<blob>="([^"]*)""#)
        .captures(&attrs)
        .map(|c| c[1].to_owned())
        .unwrap_or_default();
    let pw = command(
        "security",
        &["find-generic-password", "-s", h, "-a", &acct, "-w"],
        None,
        10,
    )?;
    Ok((acct, pw.trim_end_matches('\n').to_owned()))
}

fn session() -> &'static Mutex<HashMap<String, String>> {
    static S: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    S.get_or_init(Default::default)
}

fn login(base: &str) -> Result<String> {
    let (user, pw) = credentials(base)?;
    // 제어 서버는 Origin 이 자기 자신이 아닌 로그인 POST 를 403 으로 거절한다.
    let (status, head, _) = curl(&format!(
        "url = {}\nheader = {}\nheader = {}\ndata-urlencode = {}\ndata-urlencode = {}\n",
        q(&format!("{base}/login")),
        q(&format!("Origin: {base}")),
        q(&format!("Referer: {base}/login")),
        q(&format!("username={user}")),
        q(&format!("password={pw}")),
    ))
    .map_err(|e| format!("미리보기 로그인: {e}"))?;
    let cookie = head
        .lines()
        .filter_map(|l| l.split_once(':'))
        .filter(|(k, _)| k.trim().eq_ignore_ascii_case("set-cookie"))
        .filter_map(|(_, v)| v.split(';').next())
        .map(str::trim)
        .find(|c| c.contains('='))
        .map(str::to_owned);
    match cookie {
        Some(c) if (200..400).contains(&status) => {
            session().lock().unwrap().insert(base.into(), c.clone());
            Ok(c)
        }
        _ => Err(format!("미리보기 로그인 실패 (HTTP {status})")),
    }
}

/// 로그인한 GET. 쿠키가 없거나 거절되면(401, 로그인 화면으로 303) 한 번 다시 로그인한다.
fn get(base: &str, path: &str) -> Result<String> {
    let mut cookie = session().lock().unwrap().get(base).cloned();
    for attempt in 0..2 {
        let ck = match cookie.take() {
            Some(c) => c,
            None => login(base)?,
        };
        let (status, _, body) = curl(&format!(
            "url = {}\nheader = {}\n",
            q(&format!("{base}{path}")),
            q(&format!("Cookie: {ck}"))
        ))
        .map_err(|e| format!("미리보기 {path}: {e}"))?;
        if (200..300).contains(&status) {
            return Ok(body);
        }
        if (status == 401 || (300..400).contains(&status)) && attempt == 0 {
            session().lock().unwrap().remove(base);
            continue;
        }
        return Err(format!("미리보기 {path}: HTTP {status}"));
    }
    Err(format!("미리보기 {path}: 로그인 뒤에도 거절"))
}

fn plain(s: &str) -> String {
    let t = rx(r"<[^>]+>").replace_all(s, " ");
    let t = html_escape::decode_html_entities(&t);
    t.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// `/previews/rows` 조각 → 슬롯 카드 목록.
pub fn parse_rows(page: &str) -> Vec<Value> {
    page.split(r#"<section class="preview-card"#)
        .skip(1)
        .map(|chunk| {
            let cap = |re: &str| {
                rx(re)
                    .captures(chunk)
                    .map(|c| plain(&c[1]))
                    .unwrap_or_default()
            };
            let refs = chunk
                .split(r#"<div class="ref">"#)
                .skip(1)
                .map(|r| {
                    let get = |re: &str| rx(re).captures(r).map(|c| c[1].to_owned());
                    json!({
                        "app": get(r#"class="ref-app">(?s)(.*?)</div>"#).map(|s| plain(&rx(r"<small>.*?</small>").replace(&s, ""))),
                        "repo": get(r"<small>([^<]*)</small>").map(|s| plain(&s)),
                        "title": get(r#"class="ref-title">(?s)(.*?)</div>"#).map(|s| plain(&s)),
                        "url": get(r#"class="ref-url" href="([^"]+)""#).map(|s| html_escape::decode_html_entities(&s).into_owned()),
                    })
                })
                .collect::<Vec<_>>();
            let urls = rx(r#"class="endpoint" href="([^"]+)"[^>]*>\s*<span>([^<]*)</span>"#)
                .captures_iter(chunk)
                .map(|c| json!({"label": plain(&c[2]), "url": html_escape::decode_html_entities(&c[1])}))
                .collect::<Vec<_>>();
            json!({
                "slot": cap(r#"class="slot">\s*#(\d+)"#).parse::<u64>().ok(),
                "tone": cap(r#"^\s*tone-([\w-]+)"#),
                "state": cap(r#"<span class="state ([\w-]+)""#),
                "label": cap(r#"<span class="state [\w-]+">([^<]*)</span>"#),
                "detail": cap(r#"<span class="detail">([^<]*)</span>"#),
                "refs": refs,
                "urls": urls,
            })
        })
        .collect()
}

type Cache = Mutex<HashMap<String, (f64, Result<Value>)>>;

fn cached(key: String, ttl: f64, f: impl FnOnce() -> Result<Value>) -> Result<Value> {
    static C: OnceLock<Cache> = OnceLock::new();
    let c = C.get_or_init(Default::default);
    if let Some((_, v)) = c
        .lock()
        .unwrap()
        .get(&key)
        .filter(|(t, v)| now() - t < if v.is_ok() { ttl } else { ERR_TTL })
    {
        return v.clone();
    }
    let v = f();
    c.lock().unwrap().insert(key, (now(), v.clone()));
    v
}

fn log_tail(base: &str, slot: u64) -> Value {
    cached(format!("log:{base}:{slot}"), ROWS_TTL, || {
        let page = get(base, &format!("/previews/{slot}/log"))?;
        let body = rx(r"(?s)<pre[^>]*>(.*?)</pre>")
            .captures(&page)
            .map(|c| c[1].to_owned())
            .unwrap_or(page);
        let text =
            html_escape::decode_html_entities(&rx(r"<[^>]+>").replace_all(&body, "")).into_owned();
        let lines = text
            .lines()
            .filter(|l| !l.trim().is_empty())
            .collect::<Vec<_>>();
        Ok(json!(lines[lines.len().saturating_sub(LOG_LINES)..]))
    })
    .unwrap_or(Value::Null)
}

/// An epic's PR addresses (`epic.json` `qa.*.pr_url`), trimmed and lowercased to compare with a card's refs.
fn epic_prs(epic_json: &Value) -> Vec<String> {
    epic_json["qa"]
        .as_object()
        .map(|q| {
            q.values()
                .filter_map(|e| e["pr_url"].as_str())
                .map(|u| u.trim_end_matches('/').to_lowercase())
                .collect()
        })
        .unwrap_or_default()
}

/// 묶음의 미리보기: `config.env` `QA_PREVIEW_URL` 의 제어 서버에서 PR 참조가 모두 에픽 PR(`epic.json` `qa.*.pr_url`)인
/// 슬롯을 찾고, 없으면 `epic.json` `preview.slot` 의 슬롯을 쓴다(그 슬롯의 PR 이 에픽 PR 과 다르면 `stale`).
/// 그 슬롯을 다른 등록 에픽(`others`: 에픽 키와 그 `epic.json`)의 PR 이 차지했으면 그 에픽의 미리보기이므로 상태·주소·로그를
/// 붙이지 않고 `taken_by` 에 그 에픽을 적는다.
/// 제어 서버를 못 읽으면 `epic.json` 의 슬롯·주소에 `error` 를 붙여 돌려준다. 둘 다 없으면 null.
pub fn for_set(base: &str, epic_json: &Value, others: &[(String, Value)]) -> Value {
    let base = base.trim().trim_end_matches('/');
    let rec = &epic_json["preview"];
    if base.is_empty() && !rec.is_object() {
        return Value::Null;
    }
    if base.is_empty() {
        return fallback(base, rec, json!("config.env 에 QA_PREVIEW_URL 없음"));
    }
    match cached(format!("rows:{base}"), ROWS_TTL, || {
        Ok(json!(parse_rows(&get(base, "/previews/rows")?)))
    }) {
        Ok(cards) => from_cards(base, &cards, epic_json, others, |slot| log_tail(base, slot)),
        Err(e) if rec.is_object() => fallback(base, rec, json!(e)),
        Err(_) => Value::Null,
    }
}

/// `epic.json` 의 슬롯·주소만으로 만든 미리보기 (제어 서버의 카드를 쓸 수 없을 때).
fn fallback(base: &str, rec: &Value, error: Value) -> Value {
    json!({"slot": rec["slot"], "base": base, "state": null, "label": null, "detail": null,
           "urls": array(&rec["urls"]).iter().map(|u| json!({"label": host(text(u)).split('-').next().unwrap_or(""), "url": u})).collect::<Vec<_>>(),
           "refs": [], "log": null, "stale": false, "taken_by": null, "error": error, "at": iso()})
}

/// 제어 서버의 카드 목록에서 이 에픽의 미리보기를 고른다 (`for_set`). `log`: 배포 중·실패한 슬롯의 빌드 로그 끝.
fn from_cards(
    base: &str,
    cards: &Value,
    epic_json: &Value,
    others: &[(String, Value)],
    log: impl FnOnce(u64) -> Value,
) -> Value {
    let rec = &epic_json["preview"];
    let want = epic_prs(epic_json);
    // 카드의 PR 참조 (브랜치 참조는 빼고)
    let prs_of = |c: &Value| {
        array(&c["refs"])
            .iter()
            .filter_map(|r| r["url"].as_str())
            .map(|u| u.trim_end_matches('/').to_lowercase())
            .filter(|h| h.contains("/pull/"))
            .collect::<Vec<_>>()
    };
    // 에픽 PR 에는 미리보기에 들어가지 않는 서브모듈(테스트 자동화 등)도 있으므로, 카드의 PR 참조가 모두
    // 에픽 PR 이면 그 에픽의 미리보기로 본다.
    let all_in = |c: &Value, prs: &[String]| {
        let mine = prs_of(c);
        !mine.is_empty() && mine.iter().all(|h| prs.contains(h))
    };
    let by_pr = array(cards).iter().find(|c| all_in(c, &want));
    let card = by_pr.or_else(|| {
        array(cards)
            .iter()
            .find(|c| rec["slot"].as_u64().is_some() && c["slot"] == rec["slot"])
    });
    let Some(card) = card else {
        return if rec.is_object() {
            fallback(
                base,
                rec,
                json!(format!(
                    "제어 서버에 #{} 슬롯이 없음 (삭제됨?)",
                    rec["slot"]
                )),
            )
        } else {
            Value::Null
        };
    };
    if by_pr.is_none() {
        let owner = others
            .iter()
            .find(|(_, e)| all_in(card, &epic_prs(e)))
            .map(|(k, _)| k.clone());
        if let Some(owner) = owner {
            return json!({"slot": card["slot"], "base": base, "state": null, "label": null, "detail": null,
                          "urls": [], "refs": card["refs"], "log": null, "stale": false, "taken_by": owner,
                          "error": null, "at": iso()});
        }
    }
    let mut p = card.clone();
    let quiet = matches!(text(&p["state"]), "on" | "off");
    p["log"] = match p["slot"].as_u64() {
        Some(slot) if !quiet => log(slot),
        _ => Value::Null,
    };
    p["base"] = json!(base);
    p["stale"] = json!(by_pr.is_none() && !want.is_empty());
    p["taken_by"] = Value::Null;
    p["error"] = Value::Null;
    p["at"] = json!(iso());
    p
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROWS: &str = r#"<section class="preview-card tone-on">
    <header><div class="slot">#1</div>
      <div class="state-box"><span class="state on">켜짐</span></div></header>
    <div class="refs"><div class="ref">
    <div class="ref-app"><span class="app-dot app-rails"></span>서버<small>plang_rails</small></div>
    <div class="ref-target"><div class="ref-title"><span class="badge neutral">브랜치</span> <b>develop</b> </div>
      <a class="ref-url" href="https://github.com/o/plang_rails/tree/develop" target="_blank">x</a></div>
  </div></div>
    <footer class="endpoints"><a class="endpoint" href="https://teacher-1.example" target="_blank"><span>대시보드</span>teacher-1</a></footer>
  </section><section class="preview-card tone-busy">
    <header><div class="slot">#2</div>
      <div class="state-box"><span class="state busy">빌드 중</span><span class="detail">8초째</span></div></header>
    <div class="refs"><div class="ref">
    <div class="ref-app"><span class="app-dot"></span>서버<small>plang_rails</small></div>
    <div class="ref-target"><div class="ref-title">PR #2577 [PSQ-1265] QA &amp; 옵션</div>
      <a class="ref-url" href="https://github.com/o/plang_rails/pull/2577" target="_blank">x</a></div>
  </div></div></section>"#;

    #[test]
    fn quotes_curl_config() {
        assert_eq!(q(r#"a"b\c"#), r#""a\"b\\c""#);
    }

    #[test]
    fn parses_cards() {
        let c = parse_rows(ROWS);
        assert_eq!(c.len(), 2);
        assert_eq!(c[0]["slot"], 1);
        assert_eq!(c[0]["state"], "on");
        assert_eq!(c[0]["label"], "켜짐");
        assert_eq!(c[0]["refs"][0]["app"], "서버");
        assert_eq!(c[0]["refs"][0]["repo"], "plang_rails");
        assert_eq!(c[0]["refs"][0]["title"], "브랜치 develop");
        assert_eq!(c[0]["urls"][0]["label"], "대시보드");
        assert_eq!(c[1]["tone"], "busy");
        assert_eq!(c[1]["detail"], "8초째");
        assert_eq!(c[1]["refs"][0]["title"], "PR #2577 [PSQ-1265] QA & 옵션");
        assert_eq!(
            c[1]["refs"][0]["url"],
            "https://github.com/o/plang_rails/pull/2577"
        );
    }

    fn epic(slot: u64, prs: &[&str]) -> Value {
        json!({"preview": {"slot": slot, "urls": []},
               "qa": prs.iter().enumerate().map(|(i, u)| (i.to_string(), json!({"pr_url": u}))).collect::<serde_json::Map<_, _>>()})
    }

    #[test]
    fn finds_the_slot_by_epic_pr() {
        let c = parse_rows(ROWS);
        let p = from_cards(
            "b",
            &json!(c),
            &epic(1, &["https://github.com/o/plang_rails/pull/2577"]),
            &[],
            |_| json!(["로그"]),
        );
        assert_eq!(p["slot"], 2);
        assert_eq!(p["stale"], false);
        assert_eq!(p["taken_by"], Value::Null);
        assert_eq!(p["log"], json!(["로그"]));
    }

    #[test]
    fn a_slot_another_epic_took_is_not_shown_as_ours() {
        let c = parse_rows(ROWS);
        let others = [(
            "PSQ-1361".to_string(),
            epic(2, &["https://github.com/o/plang_rails/pull/2577"]),
        )];
        let p = from_cards(
            "b",
            &json!(c),
            &epic(2, &["https://github.com/o/plang_rails/pull/1"]),
            &others,
            |_| json!(["로그"]),
        );
        assert_eq!(p["slot"], 2);
        assert_eq!(p["taken_by"], "PSQ-1361");
        assert_eq!(p["state"], Value::Null);
        assert_eq!(p["urls"], json!([]));
        assert_eq!(p["log"], Value::Null);
    }

    #[test]
    fn a_slot_with_unknown_prs_stays_ours_but_stale() {
        let c = parse_rows(ROWS);
        let p = from_cards(
            "b",
            &json!(c),
            &epic(2, &["https://github.com/o/plang_rails/pull/1"]),
            &[],
            |_| Value::Null,
        );
        assert_eq!(p["slot"], 2);
        assert_eq!(p["stale"], true);
        assert_eq!(p["taken_by"], Value::Null);
        assert_eq!(p["state"], "busy");
    }
}
