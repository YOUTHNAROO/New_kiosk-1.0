"""프로젝트 루트에서 실행하는 전체 공간 순회 검사. 실제 장비와 네트워크는 사용하지 않는다."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def check_directory(page):
    def tap(label):
        page.get_by_role('button', name=label, exact=True).first.tap()

    dialog = page.locator('.fg-photo-dialog')

    def close():
        dialog.get_by_role('button', name='닫기').tap()
        expect(dialog).to_have_count(0)

    seen = set()
    details = photos = codes = exits = 0
    page.locator('.kk-tile[data-service=facility]').tap()
    page.locator('.fg-3d').wait_for()
    for floor in ['1F', 'B1', 'B2', '2F', '3F']:
        tap(floor)
        tap('오늘의 공간 일정')
        expect(page.locator('.fg-today')).to_be_visible()
        close()
        while True:
            pager = page.locator('.fg-pages b')
            number = pager.inner_text()
            rows = page.locator('.fg-room-row')
            assert rows.count() > 0
            for row in rows.all():
                main = row.locator('.fg-room-main')
                name = main.get_attribute('aria-label')
                assert name and (floor, name) not in seen, (floor, name, number)
                seen.add((floor, name))
                info = row.locator('.fg-room-info')
                if info.count():
                    info.tap()
                    expect(dialog.locator('h2')).to_contain_text(name)
                    expect(dialog.locator('.fg-info')).to_contain_text('오늘의 공간 일정')
                    close()
                    details += 1
                photo = row.locator('.fg-photo-open')
                if photo.count():
                    photo.tap()
                    image = dialog.locator('img')
                    expect(image).to_be_visible()
                    assert image.evaluate('async img => { await img.decode(); return img.naturalWidth > 0; }')
                    tap('길찾기')
                    expect(page.locator('.fg-walk-head')).to_contain_text(name)
                    tap('길찾기 종료')
                    photos += 1
                main.tap()
                if page.locator('.fg-exit-title').count():
                    tap('안내 닫기')
                    exits += 1
                else:
                    expect(page.locator('.fg-walk-head')).to_contain_text(name)
                    assert page.locator('.fg-direction').inner_text().strip()
                    tap('모바일 길찾기')
                    expect(page.locator('.fg-mobile canvas')).to_be_visible()
                    close()
                    codes += 1
                    tap('길찾기 종료')
                expect(pager).to_have_text(number)
                expect(main).to_have_attribute('aria-label', name)
            if page.get_by_label('다음 목록', exact=True).is_disabled():
                break
            tap('다음 목록')
        print(floor, sum(f == floor for f, _ in seen), 'OK')
    print('Rows, details, photos, QR codes, exit shortcuts:', len(seen), details, photos, codes, exits)
    assert (len(seen), details, photos, codes, exits) == (82, 81, 18, 81, 1)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'), headless=True)
    page = browser.new_page(viewport={'width':1080, 'height':1920}, has_touch=True, offline=True, reduced_motion='reduce')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(Path('kiosk.html').resolve().as_uri(), wait_until='networkidle')
    check_directory(page)
    assert not errors, errors
    browser.close()
