use boa_engine::{Context, Source};
use reqwest::blocking::Client;
use scraper::{Html, Selector};
use serde::Serialize;
use std::env;
use std::time::Duration;

#[derive(Serialize)]
struct EngineOutput {
    engine: String,
    url: String,
    status: u16,
    title: String,
    content: String,
    links: Vec<String>,
    eval_result: Option<String>,
}

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 3 || args[1] != "fetch" {
        eprintln!("Usage: nexus-engine fetch <url> [--eval <js>] [--selector <css>] [--dump text|html|links]");
        std::process::exit(1);
    }

    let url = &args[2];
    let mut eval_code: Option<String> = None;
    let mut css_selector: Option<String> = None;
    let mut dump_mode = "text".to_string();

    let mut i = 3;
    while i < args.len() {
        match args[i].as_str() {
            "--eval" if i + 1 < args.len() => {
                eval_code = Some(args[i + 1].clone());
                i += 2;
            }
            "--selector" if i + 1 < args.len() => {
                css_selector = Some(args[i + 1].clone());
                i += 2;
            }
            "--dump" if i + 1 < args.len() => {
                dump_mode = args[i + 1].clone();
                i += 2;
            }
            _ => i += 1,
        }
    }

    // 1. Stealth HTTP Client with Cookie Store
    let client = Client::builder()
        .user_agent("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")
        .cookie_store(true)
        .timeout(Duration::from_secs(20))
        .build()
        .expect("Failed to build HTTP client");

    let res = match client.get(url).send() {
        Ok(r) => r,
        Err(e) => {
            eprintln!("Fetch Error: {}", e);
            std::process::exit(1);
        }
    };

    let status = res.status().as_u16();
    let html_raw = res.text().unwrap_or_default();

    // 2. HTML5 DOM Parsing
    let document = Html::parse_document(&html_raw);
    let title_sel = Selector::parse("title").unwrap();
    let title = document
        .select(&title_sel)
        .next()
        .map(|el| el.text().collect::<String>().trim().to_string())
        .unwrap_or_default();

    let a_sel = Selector::parse("a[href]").unwrap();
    let links: Vec<String> = document
        .select(&a_sel)
        .filter_map(|el| el.value().attr("href"))
        .filter(|h| h.starts_with("http"))
        .take(20)
        .map(|s| s.to_string())
        .collect();

    let content = if let Some(sel_str) = css_selector {
        let sel = Selector::parse(&sel_str).unwrap_or_else(|_| Selector::parse("body").unwrap());
        document
            .select(&sel)
            .map(|el| el.text().collect::<Vec<_>>().join(" "))
            .collect::<Vec<_>>()
            .join("\n")
    } else if dump_mode == "html" {
        html_raw.chars().take(5000).collect()
    } else {
        let body_sel = Selector::parse("body").unwrap();
        document
            .select(&body_sel)
            .next()
            .map(|el| {
                el.text()
                    .map(|t| t.trim())
                    .filter(|t| !t.is_empty())
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .unwrap_or_default()
            .chars()
            .take(3000)
            .collect()
    };

    // 3. Embedded JavaScript Engine Execution (Boa JS Runtime)
    let eval_result = if let Some(js) = eval_code {
        let mut context = Context::default();
        let setup = format!(
            "const document = {{ title: {:?}, URL: {:?} }}; const window = {{ location: {{ href: {:?} }} }};",
            title, url, url
        );
        let _ = context.eval(Source::from_bytes(setup.as_bytes()));
        match context.eval(Source::from_bytes(js.as_bytes())) {
            Ok(val) => Some(val.display().to_string()),
            Err(err) => Some(format!("JS Error: {}", err)),
        }
    } else {
        None
    };

    let out = EngineOutput {
        engine: "nexus-native-rust-engine-v1".to_string(),
        url: url.clone(),
        status,
        title,
        content,
        links,
        eval_result,
    };

    println!("{}", serde_json::to_string_pretty(&out).unwrap());
}
