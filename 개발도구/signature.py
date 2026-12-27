"""Build NICE signature skin files from the kiosk's static layout. No signature capture."""
from pathlib import Path
import json,os,shutil
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent.parent
target=root/'windows'/'Signature'
target.mkdir(exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(channel=os.getenv('BROWSER_CHANNEL') or None)
    page=b.new_page(viewport={'width':960,'height':816})
    page.goto((root/'개발도구'/'signature.html').as_uri())
    page.evaluate("document.fonts.ready")
    assert page.locator('.logo').evaluate('e=>e.naturalWidth > 0')
    for units in [7,6,5,4]:
        page.locator('main').evaluate('(el,u)=>el.style.transform="scale("+u/7+")"',units)
        layout={}
        for key,selector in [('Skin','main'),('SignDlg','section'),('ButtonOK','#ok'),('ButtonRetry','#retry'),('ButtonCancel','#cancel')]:
            bounds=page.locator(selector).bounding_box()
            rect={k:round(v) for k,v in bounds.items()}
            layout[key]=rect
            if key.startswith('Button'):
                page.screenshot(clip=rect,path=target/f'{units}-{key}.jpg',type='jpeg',quality=98)
        assert layout['SignDlg']['width']==128*units and layout['SignDlg']['height']==64*units
        page.locator('nav').evaluate("e=>e.style.visibility='hidden'")
        page.screenshot(clip=layout['Skin'],path=target/f'{units}-Skin.png')
        page.locator('nav').evaluate("e=>e.style.visibility='visible'")
        (target/f'{units}.json').write_text(json.dumps(layout,indent=2)+'\n')
    # Show exactly the installed files, including the separate JPEG buttons.
    page.locator('main').evaluate('e=>e.style.transform=""')
    files={x.stem.split('-',1)[1]:x.as_uri() for x in target.glob('7-*.*')}
    page.evaluate("""async paths=>{
      document.body.replaceChildren();
      for (const [key,src] of Object.entries(paths.files)) {
        const i=new Image(); i.src=src; i.style.position='absolute';
        i.style.left=paths.layout[key].x+'px';i.style.top=paths.layout[key].y+'px';
        document.body.append(i); await i.decode();
      }
    }""",{'files':dict(sorted(files.items(),key=lambda item:item[0]!='Skin')),'layout':json.loads((target/'7.json').read_text())})
    page.screenshot(path=root/'server/wwwroot/signature.png')
    shutil.copyfile(root/'server/wwwroot/signature.png',root/'docs/screenshots/signature.png')
    b.close()
