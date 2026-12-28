"""Exercise the app in a real browser and save desktop and mobile screenshots."""

import argparse
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "docs"
EVIDENCE = ROOT / "tests" / "evidence"
PREFIX = "/filesure-preview"


class PreviewHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript"}

    def do_GET(self):
        if not self.path.startswith(PREFIX + "/"):
            self.send_error(404)
            return
        self.path = self.path[len(PREFIX):]
        super().do_GET()

    def log_message(self, *_):
        pass


def query(page, text):
    field = page.get_by_role("searchbox", name="Company name or CIN")
    field.fill(text)
    field.press("Enter")
    return field


def verify_search(page, url):
    failures = []
    page.on("pageerror", lambda error: failures.append(str(error)))
    with page.expect_response(lambda response: response.url.endswith(PREFIX + "/data/companies.json")) as request:
        page.goto(url)
    expect(page.get_by_role("heading", name="Start with a company name or CIN")).to_be_visible()
    assert request.value.ok and len(request.value.json()) == 600, "Expected the served 600-record snapshot"
    assert page.locator(".search-hero").evaluate("node => getComputedStyle(node).backgroundColor") == "rgb(20, 47, 64)"
    icon_url = page.locator('link[rel="icon"]').evaluate("link => link.href")
    assert icon_url == url + "favicon.svg", "Expected a repository-relative favicon"
    icon = page.request.get(icon_url)
    assert icon.ok and icon.headers["content-type"] == "image/svg+xml" and "<svg" in icon.text()
    results = page.locator("#search-output")
    cards = results.locator(".company-row")

    query(page, "Everlne Foods Pvt Ltd")
    expect(cards).to_have_count(1)
    expect(cards.first).to_contain_text("Quillon Agro India Private Limited")
    expect(cards.first).to_contain_text("Close former-name match")
    expect(cards.first).to_contain_text("Everline Foods Pvt Ltd")
    expect(cards.first).to_contain_text("U91543WB1991PTC100411")
    query(page, "Vasundhara")
    expect(cards.first.locator(".match-note")).to_have_text("Close name match")
    expect(results.get_by_text("Check the name and CIN for close matches.", exact=False)).to_have_count(1)
    print("600 records loaded under the project path; typo and former-name evidence passed.", flush=True)

    field = query(page, "Manthan Logistics Private Limited")
    page.get_by_label("State", exact=True).select_option("Telangana")
    page.get_by_label("Status", exact=True).select_option("Active")
    expect(cards).to_have_count(2)
    expect(cards.nth(0)).to_contain_text("U16488TG1997PTC100685")
    expect(cards.nth(1)).to_contain_text("U98736TG2000PTC157129")
    expect(cards.locator("time").nth(0)).to_have_attribute("datetime", "1997-10-23")
    expect(cards.locator("time").nth(1)).to_have_attribute("datetime", "2000-12-05")
    details = results.locator("details")
    summary = details.locator("summary")
    expect(summary).to_have_text("3 matching companies outside your filters")
    expect(details.locator("ul")).to_be_hidden()
    summary.press("Enter")
    expect(details.locator("ul")).to_be_visible()
    expect(details.locator("ul")).to_contain_text("U10578RJ2006PTC147813")
    summary.press("Space")
    expect(details.locator("ul")).to_be_hidden()
    field = query(page, "U63241UP2023PTC100000")
    expect(cards).to_have_count(0)
    expect(results.locator("summary")).to_have_text("1 matching company outside your filters")
    results.get_by_role("button", name="Clear filters").click()
    expect(field).to_have_value("U63241UP2023PTC100000")
    expect(cards).to_have_count(1)
    expect(cards.first).to_contain_text("Chandika Textiles Private Limited")
    assert page.url == url, "Exact CIN search must keep the current page"

    typo = "U63241UP2023PTC1000007"
    query(page, typo)
    expect(results.get_by_role("heading", name="No exact CIN match")).to_be_visible()
    expect(cards).to_have_count(0)
    results.get_by_role("button", name="Show this record").click()
    expect(results.get_by_role("heading", name="Selected CIN record")).to_be_visible()
    expect(cards.first).to_contain_text("U63241UP2023PTC100000")
    expect(field).to_have_value(typo)
    assert page.url == url, "Confirming a CIN must keep the current page"
    print("AND filtering, duplicate CIN/date display, excluded exact match recovery, and CIN confirmation passed.", flush=True)

    query(page, "Bluepeak Hospital")
    expect(results.get_by_role("heading", name="No companies found")).to_be_visible()
    results.get_by_role("button", name="Edit search").click()
    expect(field).to_be_focused()
    expect(field).to_have_value("Bluepeak Hospital")
    query(page, "ab")
    expect(field).to_have_attribute("aria-invalid", "true")
    expect(page.locator("#query-feedback")).to_contain_text("Enter a little more of the name")
    query(page, "x" * 101)
    expect(page.locator("#query-feedback")).to_contain_text("Search is too long")
    expect(field).to_have_value("x" * 101)

    query(page, "")
    page.get_by_label("Status", exact=True).select_option("Active")
    expect(results.get_by_role("heading", name="Companies by filter")).to_be_visible()
    expect(results.get_by_text("Showing 12 of 339 companies.", exact=False)).to_be_visible()
    results.get_by_role("button", name="Show 12 more companies").click()
    expect(cards).to_have_count(24)
    expect(cards.nth(12).get_by_role("heading")).to_be_focused()
    assert failures == [], f"Uncaught browser errors: {failures}"
    print("No-result, invalid, overlong, filtered browsing and pagination states passed.", flush=True)


def verify_retry(page, url):
    calls = 0

    def handle(route):
        nonlocal calls
        calls += 1
        if calls == 1:
            route.fulfill(status=503, body="Test snapshot outage")
        else:
            route.continue_()

    page.route("**/data/companies.json", handle)
    page.goto(url)
    expect(page.get_by_role("heading", name="Company records could not load")).to_be_visible()
    field = page.get_by_role("searchbox")
    field.fill("Chandika Textiles")
    page.get_by_role("button", name="Retry loading").click()
    expect(page.locator("#search-output .company-row").first).to_be_visible()
    expect(field).to_have_value("Chandika Textiles")
    assert calls == 2, f"Expected one failed load and one retry, got {calls}"
    print("Data-load error and retry preserved the query and recovered real results.", flush=True)


def measure_browser_performance(page, url):
    page.goto(url)
    expect(page.locator(".company-row")).to_have_count(0)
    measurements = page.evaluate("""async () => {
      const nav = performance.getEntriesByType('navigation')[0];
      const response = await fetch('./data/companies.json');
      const data = await response.json();
      const {createCompanySearch} = await import('./js/company-search.mjs');
      const search = createCompanySearch(data);
      for (let i = 0; i < 30; i++) search('Manthan Logistics Private Limited');
      const timings = [];
      for (let i = 0; i < 500; i++) {
        const start = performance.now();
        search(i % 2 ? 'Manthan Logistics Private Limited' : 'Everline Foods');
        timings.push(performance.now() - start);
      }
      timings.sort((a, b) => a - b);
      return {domContentLoadedMs: nav.domContentLoadedEventEnd, loadEventMs: nav.loadEventEnd,
        dataTransferBytes: performance.getEntriesByType('resource').find(x => x.name.endsWith('/data/companies.json'))?.transferSize,
        searchP50Ms: timings[250], searchP95Ms: timings[474], searchMaxMs: timings.at(-1), iterations: timings.length};
    }""")
    print(f"Measured browser performance (Chromium {page.context.browser.version}): {json.dumps(measurements)}", flush=True)


def verify_copy_cin(page, url):
    page.goto(url)
    query(page, "Manthan Logistics Private Limited")
    rows = page.locator(".company-row")
    first = rows.nth(0)
    second = rows.nth(1)
    first_cin = first.locator(".company-cin").inner_text()
    second_cin = second.locator(".company-cin").inner_text()
    writes = []
    page.evaluate("""() => Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {
      writeText: text => { window.clipboardWrites.push(text); return window.rejectClipboard
        ? Promise.reject(new DOMException('denied', 'NotAllowedError')) : Promise.resolve(); }
    }})""")
    page.evaluate("window.clipboardWrites=[]; window.rejectClipboard=false")
    button = first.get_by_role("button", name=f"Copy CIN {first_cin} for Manthan Logistics Private Limited")
    button.focus()
    button.press("Enter")
    expect(first.locator(".copy-feedback")).to_have_text("Copied")
    expect(button).to_be_focused()
    assert page.locator("#search-announcement").inner_text() == f"Copied CIN {first_cin}."
    page.wait_for_timeout(1000)
    second_button = second.locator(".copy-cin")
    second_button.click()
    expect(second.locator(".copy-feedback")).to_have_text("Copied")
    page.wait_for_timeout(1150)
    expect(first.locator(".copy-feedback")).to_be_empty()
    expect(second.locator(".copy-feedback")).to_have_text("Copied")
    page.evaluate("window.rejectClipboard=true")
    first.locator(".copy-cin").click()
    page.wait_for_timeout(100)
    expect(first.locator(".copy-feedback")).to_be_empty()
    assert page.evaluate("window.clipboardWrites") == [first_cin, second_cin, first_cin]
    page.get_by_label("State", exact=True).select_option("Telangana")
    expect(rows).to_have_count(2)
    page.get_by_label("Status", exact=True).select_option("Active")
    expect(rows).to_have_count(2)
    expect(page.locator('[data-action="show-more"]')).to_be_hidden()
    # Clear only the query to browse the full 24-record filter set. The 12-record
    # page size means the truthful next batch label is 12, not 2.
    field = page.get_by_role("searchbox")
    field.fill("")
    field.press("Enter")
    expect(rows).to_have_count(12)
    more = page.get_by_role("button", name="Show 12 more companies")
    more.click()
    expect(rows).to_have_count(24)
    expect(more).to_be_hidden()
    assert page.locator(".company-meta dt").all_inner_texts()[:4] == ["State", "Incorporated", "Status", "Paid-up capital"]
    print("Copy CIN success/rejection, per-record timeout, exact text, keyboard focus, zero-remaining search and 24-record filter pagination passed.", flush=True)


def verify_motion_preferences(browser, url):
    reduced = browser.new_page(viewport={"width": 1440, "height": 960}, reduced_motion="reduce")
    reduced.goto(url)
    field = reduced.locator(".query-field")
    button = reduced.locator(".button-search")
    select = reduced.locator("#state-filter")
    expect(reduced.get_by_role("heading", name="Start with a company name or CIN")).to_be_visible()
    values = reduced.evaluate("""() => Object.fromEntries(['.query-field','.button-search','.examples button','#state-filter']
      .map(selector => [selector, getComputedStyle(document.querySelector(selector)).transitionDuration]))""")
    assert set(values.values()) == {"0s"}, values
    desktop_duration = reduced.evaluate("getComputedStyle(document.querySelector('.button-search')).transitionProperty")
    assert desktop_duration == "none", desktop_duration
    focus = button.evaluate("node => { node.focus(); return getComputedStyle(node).outlineStyle }")
    assert focus == "solid", f"Reduced motion removed visible focus: {focus}"
    query(reduced, "Manthan Logistics Private Limited")
    row = reduced.locator(".company-row").first
    expect(row).to_be_visible()
    cin = row.locator(".company-cin").inner_text()
    reduced.evaluate("""() => Object.defineProperty(navigator, 'clipboard', {configurable: true,
      value: {writeText: text => { window.copiedCin = text; return Promise.resolve(); }}})""")
    row.locator(".copy-cin").click()
    feedback = row.locator(".copy-feedback")
    expect(feedback).to_have_text("Copied")
    assert reduced.evaluate("window.copiedCin") == cin
    pseudo = reduced.evaluate("node => getComputedStyle(node, '::before').content", feedback.element_handle())
    assert pseudo == '"✓"', f"Expected decorative copy checkmark: {pseudo}"
    expect(feedback).to_have_text("Copied")
    reduced.close()

    touch = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
    touch.goto(url)
    hover_capable = touch.evaluate("matchMedia('(hover: hover) and (pointer: fine)').matches")
    assert not hover_capable, "Mobile touch context unexpectedly reports fine hover capability"
    touch.close()
    print("Reduced-motion transitions disabled, keyboard focus retained, decorative checkmark verified, and hover restricted away from touch devices.", flush=True)


def verify_keyboard(page, url):
    def tab_to(target):
        for _ in range(12):
            if target.evaluate("node => node === document.activeElement"):
                break
            page.keyboard.press("Tab")
        expect(target).to_be_focused()

    page.goto(url)
    field = page.get_by_role("searchbox")
    expect(page.get_by_role("heading", name="Start with a company name or CIN")).to_be_visible()
    page.keyboard.press("Tab")
    expect(page.get_by_role("link", name="Skip to company search")).to_be_focused()
    page.keyboard.press("Enter")
    page.keyboard.press("Tab")
    expect(field).to_be_focused()
    assert field.evaluate("node => getComputedStyle(node.parentElement).outlineStyle") == "solid"
    page.keyboard.insert_text("U63241UP2023PTC1000007")
    page.keyboard.press("Enter")
    confirm = page.get_by_role("button", name="Show this record")
    expect(confirm).to_be_visible()
    tab_to(confirm)
    page.keyboard.press("Enter")
    expect(page.locator(".company-identity h3")).to_be_focused()
    expect(page.locator("#search-announcement")).to_contain_text("Selected CIN record. 1 match.")
    expect(page.locator("#query-feedback")).to_be_empty()
    expect(field).not_to_have_attribute("aria-invalid", "true")
    expect(field).not_to_have_attribute("aria-details", "query-feedback")

    page.goto(url)
    state = page.get_by_label("State", exact=True)
    status = page.get_by_label("Status", exact=True)
    expect(state).to_be_enabled()
    tab_to(state)
    page.keyboard.press("ArrowDown")
    tab_to(status)
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Tab")
    expect(state).to_have_value("Delhi")
    expect(status).to_have_value("Active")
    expect(page.get_by_text("Showing 12 of 42 companies.", exact=False)).to_be_visible()
    clear_filters = page.locator("#clear-filters")
    tab_to(clear_filters)
    page.keyboard.press("Enter")
    expect(state).to_have_value("")
    expect(status).to_have_value("")
    expect(field).to_be_focused()
    print("Keyboard-only skip, search, filters, clear filters, suggestion confirmation, visible focus, and live announcement passed.", flush=True)


def assert_no_overflow(page):
    width, scroll_width = page.evaluate("[document.documentElement.clientWidth, document.documentElement.scrollWidth]")
    assert scroll_width == width, f"Horizontal overflow at {width}px: scroll width {scroll_width}px"


def show_filtered_matches(page):
    page.get_by_label("State", exact=True).select_option("Telangana")
    page.get_by_label("Status", exact=True).select_option("Active")
    query(page, "Manthan Logistics Private Limited")
    expect(page.locator(".company-row")).to_have_count(2)
    expect(page.locator("summary")).to_have_text("3 matching companies outside your filters")


def verify_controls_and_disclosure(page):
    for selector in ("#company-query", ".button-search", "#state-filter", "#status-filter", "#clear-filters", ".exclusion-details summary"):
        assert page.locator(selector).bounding_box()["height"] >= 44, f"{selector} is below the 44 CSS px height target"
    summary = page.locator("summary")
    summary.press("Enter")
    expect(page.locator(".exclusion-details ul")).to_be_visible()
    assert_no_overflow(page)
    summary.press("Space")
    expect(page.locator(".exclusion-details ul")).to_be_hidden()


def report_screenshot_layout(page, label):
    hero_height = page.locator(".search-hero").evaluate("node => Math.round(node.getBoundingClientRect().height)")
    result_top = page.locator(".company-row").first.evaluate("node => Math.round(node.getBoundingClientRect().top + window.scrollY)")
    print(f"{label} layout: search section {hero_height}px high, first record starts at y={result_top}px.", flush=True)


def capture_screenshots(browser, url, output_dir):
    output_dir.mkdir(parents=True, exist_ok=True)
    desktop = browser.new_page(viewport={"width": 1440, "height": 960}, device_scale_factor=1)
    desktop.goto(url)
    show_filtered_matches(desktop)
    assert_no_overflow(desktop)
    desktop.screenshot(path=output_dir / "desktop.png", full_page=True)
    report_screenshot_layout(desktop, "Desktop 1440 x 960")
    desktop.close()

    mobile = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1, has_touch=True)
    mobile.goto(url)
    for width in (320, 390, 768):
        mobile.set_viewport_size({"width": width, "height": 844})
        query(mobile, "Harbourly Electricals Private Limited")
        expect(mobile.locator(".company-row")).to_have_count(3)
        assert_no_overflow(mobile)
        query(mobile, "U63241UP2023PTC1000007")
        expect(mobile.get_by_role("button", name="Show this record")).to_be_visible()
        assert_no_overflow(mobile)
        show_filtered_matches(mobile)
        verify_controls_and_disclosure(mobile)
        mobile.locator("#clear-filters").click()
    mobile.set_viewport_size({"width": 390, "height": 844})
    show_filtered_matches(mobile)
    assert_no_overflow(mobile)
    mobile.locator("summary").click()
    assert_no_overflow(mobile)
    mobile.locator("summary").click()
    mobile.screenshot(path=output_dir / "mobile.png", full_page=True)
    report_screenshot_layout(mobile, "Mobile 390 x 844")
    mobile.close()
    print(f"No document overflow at 320, 390, 768 or 1440 px. Saved both screenshots under {output_dir}.", flush=True)


def verify_browser_zoom(chromium, url):
    # A temporary extension calls the native tab zoom API to exercise real page reflow.
    with TemporaryDirectory(prefix="filesure-zoom-") as directory:
        root = Path(directory)
        extension = root / "extension"
        extension.mkdir()
        (extension / "manifest.json").write_text(json.dumps({
            "manifest_version": 3,
            "name": "FileSure browser zoom check",
            "version": "1.0",
            "background": {"service_worker": "zoom.js"},
        }), encoding="utf-8")
        (extension / "zoom.js").write_text(
            "chrome.runtime.onInstalled.addListener(() => {});", encoding="utf-8",
        )
        context = chromium.launch_persistent_context(
            root / "profile", channel="chromium", chromium_sandbox=True, timeout=12000,
            viewport={"width": 1440, "height": 960}, device_scale_factor=1,
            args=[f"--disable-extensions-except={extension}", f"--load-extension={extension}"],
        )
        try:
            worker = context.service_workers[0] if context.service_workers else context.wait_for_event("serviceworker", timeout=10000)
            page = context.new_page()
            page.bring_to_front()
            page.goto(url)
            expect(page.get_by_role("heading", name="Start with a company name or CIN")).to_be_visible()
            initial_width = page.evaluate("innerWidth")
            zoom = worker.evaluate("""async () => {
                const [tab] = await chrome.tabs.query({active: true, lastFocusedWindow: true});
                await chrome.tabs.setZoom(tab.id, 2);
                return chrome.tabs.getZoom(tab.id);
            }""")
            assert abs(zoom - 2) < 0.01, f"Expected 200% browser zoom, got {zoom}"
            page.wait_for_function("original => innerWidth <= original / 2 + 2", arg=initial_width)
            show_filtered_matches(page)
            assert_no_overflow(page)
            verify_controls_and_disclosure(page)
            query(page, "ab")
            expect(page.locator("#query-feedback")).to_contain_text("at least three")
            assert_no_overflow(page)
            query(page, "Manthan Logistics Private Limited")
            page.locator("#search-output").get_by_role("button", name="Clear filters").click()
            expect(page.get_by_role("searchbox")).to_have_value("Manthan Logistics Private Limited")
            expect(page.locator(".company-row")).to_have_count(5)
            print(f"200% Chromium page zoom passed: layout viewport {page.evaluate('innerWidth')} CSS px; no horizontal overflow or lost filter controls.", flush=True)
        finally:
            context.close()


def verify_phase_3b(page, url, output_dir):
    output_dir.mkdir(parents=True, exist_ok=True)
    trace = []
    for width in (1440, 390):
        page.set_viewport_size({"width": width, "height": 960 if width == 1440 else 844})
        page.goto(url)
        expect(page.get_by_role("heading", name="Start with a company name or CIN")).to_be_visible()
        field = page.get_by_role("searchbox")
        original_top = page.locator(".workspace").bounding_box()["y"]
        field.press_sequentially("ab", delay=30)
        page.wait_for_timeout(400)
        expect(field).not_to_have_attribute("aria-invalid", "true")
        expect(page.locator("#query-feedback")).to_be_empty()
        assert page.locator(".workspace").bounding_box()["y"] == original_top
        page.evaluate("""() => {
            window.liveTrace = [];
            const regions = document.querySelectorAll('[role="status"], [role="alert"], [aria-live]');
            for (const region of regions) {
                new MutationObserver(() => {
                    if (region.textContent.trim()) window.liveTrace.push({id: region.id, text: region.textContent});
                }).observe(region, {childList: true, characterData: true, subtree: true});
            }
        }""")
        field.press("Enter")
        expect(field).to_have_attribute("aria-invalid", "true")
        expect(page.locator("#query-feedback")).to_contain_text("at least three")
        page.wait_for_timeout(100)
        events = page.evaluate("window.liveTrace")
        assert len(events) == 1 and events[0]["id"] == "query-feedback", events
        assert field.get_attribute("aria-describedby") is None
        assert field.get_attribute("aria-details") == "query-feedback"
        trace.append({"width": width, "events": events})
        page.screenshot(path=output_dir / f"invalid-{width}.png", full_page=True)
        error_top = page.locator(".workspace").bounding_box()["y"]
        field.press_sequentially("c")
        page.wait_for_timeout(400)
        expect(field).not_to_have_attribute("aria-invalid", "true")
        expect(page.locator("#query-feedback")).to_be_empty()
        expect(field).not_to_have_attribute("aria-details", "query-feedback")
        assert page.locator(".workspace").bounding_box()["y"] == error_top
        assert page.evaluate("window.liveTrace.length") == 1
        trace.append({"width": width, "phase": "editing-invalid-input", "events": page.evaluate("window.liveTrace")})
        page.evaluate("window.liveTrace = []")
        query(page, "U63241UP2023PTC100000")
        expect(page.locator("#search-announcement")).to_have_text("Search results. 1 match. For U63241UP2023PTC100000.")
        expect(page.locator("#query-feedback")).to_be_empty()
        page.wait_for_timeout(100)
        events = page.evaluate("window.liveTrace")
        assert len(events) == 1 and events[0]["id"] == "search-announcement", events
        trace.append({"width": width, "phase": "corrected-query", "events": events})
        page.evaluate("window.liveTrace = []")
        query(page, "ab")
        expect(page.locator("#query-feedback")).to_contain_text("at least three")
        expect(page.locator("#search-announcement")).to_be_empty()
        page.wait_for_timeout(100)
        events = page.evaluate("window.liveTrace")
        assert len(events) == 1 and events[0]["id"] == "query-feedback", events
        trace.append({"width": width, "phase": "invalid-after-results", "events": events})
        page.evaluate("window.liveTrace = []")
        typo = "U63241UP2023PTC1000007"
        query(page, typo)
        expect(page.locator("#query-feedback")).to_be_empty()
        expect(page.locator("#search-announcement")).to_have_text("No exact CIN match. Check the suggested CIN.")
        page.wait_for_timeout(100)
        events = page.evaluate("window.liveTrace")
        assert len(events) == 1 and events[0]["id"] == "search-announcement", events
        trace.append({"width": width, "phase": "cin-suggestion", "events": events})
        page.evaluate("window.liveTrace = []")
        page.locator('[data-action="confirm-cin"]').click()
        expect(page.locator("#search-announcement")).to_have_text("Selected CIN record. 1 match. For U63241UP2023PTC100000.")
        expect(page.locator("#query-feedback")).to_be_empty()
        expect(field).to_have_value(typo)
        expect(field).not_to_have_attribute("aria-invalid", "true")
        expect(field).not_to_have_attribute("aria-details", "query-feedback")
        page.wait_for_timeout(100)
        events = page.evaluate("window.liveTrace")
        assert len(events) == 1 and events[0]["id"] == "search-announcement", events
        trace.append({"width": width, "phase": "cin-confirmation", "events": events})
        query(page, "Bluepeak Hospital")
        expect(page.get_by_role("heading", name="No companies found")).to_be_visible()
        page.screenshot(path=output_dir / f"zero-results-{width}.png", full_page=True)
        query(page, "U63241UP2023PTC100999")
        expect(page.locator("#search-output")).to_contain_text("Check the full CIN")
        query(page, "")
        page.get_by_label("State", exact=True).select_option("Delhi")
        page.get_by_label("Status", exact=True).select_option("Active")
        rows = page.locator(".company-row")
        more = page.locator('[data-action="show-more"]')
        expect(rows).to_have_count(12)
        expect(more).to_have_text("Show 12 more companies")
        more.click()
        expect(rows).to_have_count(24)
        expect(rows.nth(12).get_by_role("heading")).to_be_focused()
        more.click()
        expect(rows).to_have_count(36)
        expect(more).to_have_text("Show 6 more companies")
        expect(rows.nth(24).get_by_role("heading")).to_be_focused()
        more.scroll_into_view_if_needed()
        page.screenshot(path=output_dir / f"pagination-{width}.png")
        more.press("Enter")
        expect(rows).to_have_count(42)
        expect(rows.nth(36).get_by_role("heading")).to_be_focused()
        expect(more).to_be_hidden()
        expect(page.locator("#search-announcement")).to_have_text("42 companies.")
        expect(page.locator("#query-feedback")).to_be_empty()
        assert_no_overflow(page)
    (output_dir / "aria-live-trace.json").write_text(json.dumps(trace, indent=2) + "\n", encoding="utf-8")
    print("Phase 3B passed at 1440 and 390 px: stable typing, separate validation and result ARIA-live events without stale feedback, final batch of six, zero remaining and focus on the first appended record.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=("chromium", "firefox"), default="chromium")
    parser.add_argument("--evidence-dir", type=Path, default=EVIDENCE)
    args = parser.parse_args()
    handler = partial(PreviewHandler, directory=SITE)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}{PREFIX}/"
        try:
            with sync_playwright() as playwright:
                options = {"chromium_sandbox": True} if args.browser == "chromium" else {}
                with getattr(playwright, args.browser).launch(timeout=12000, **options) as browser:
                    print(f"Testing {args.browser} {browser.version}", flush=True)
                    page = browser.new_page()
                    verify_search(page, url)
                    page.close()
                    page = browser.new_page()
                    measure_browser_performance(page, url)
                    page.close()
                    page = browser.new_page()
                    verify_retry(page, url)
                    page.close()
                    page = browser.new_page()
                    verify_copy_cin(page, url)
                    page.close()
                    verify_motion_preferences(browser, url)
                    page = browser.new_page()
                    verify_keyboard(page, url)
                    page.close()
                    page = browser.new_page()
                    verify_phase_3b(page, url, args.evidence_dir)
                    page.close()
                    capture_screenshots(browser, url, args.evidence_dir)
                if args.browser == "chromium":
                    verify_browser_zoom(playwright.chromium, url)
                else:
                    print("200% native page zoom requires the Chromium smoke run.", flush=True)
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
