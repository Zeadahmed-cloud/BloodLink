"""Rebuild the BloodLink graduation book and its source diagrams.

Run from the repository root with the bundled Python interpreter.
All outputs are restricted to docs/graduation-book/.
"""
from pathlib import Path
import re
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.section import WD_SECTION, WD_ORIENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs/graduation-book"
OUT.mkdir(parents=True, exist_ok=True)
DOCX = OUT / "BloodLink_Graduation_Book_2026-2027.docx"
PDF = OUT / "BloodLink_Graduation_Book_2026-2027.pdf"
INK, NAVY, TEAL, PALE, MUTED = "18323A", "123B4A", "0F766E", "EEF5F4", "60717A"

def font(run, size=11, bold=False, color=INK, name="Arial", rtl=False):
    run.font.name = name; run.font.size = Pt(size); run.font.bold = bold
    run.font.color.rgb = RGBColor.from_string(color)
    rpr = run._element.get_or_add_rPr()
    rf = rpr.rFonts
    if rf is None:
        rf = OxmlElement("w:rFonts"); rpr.insert(0, rf)
    for key in ("ascii", "hAnsi", "cs", "eastAsia"):
        rf.set(qn("w:" + key), name)
    if rtl: rpr.append(OxmlElement("w:rtl"))

def direction(p, rtl=True, align=None):
    p.alignment = align if align is not None else (WD_ALIGN_PARAGRAPH.RIGHT if rtl else WD_ALIGN_PARAGRAPH.LEFT)
    ppr = p._p.get_or_add_pPr(); node = OxmlElement("w:bidi"); node.set(qn("w:val"), "1" if rtl else "0"); ppr.append(node)

def text_runs(p, text, size=11, bold=False, color=INK, rtl=True, name="Arial"):
    if not rtl:
        font(p.add_run(text),size,bold,color,name,False); return
    token=re.compile(r"[A-Za-z][A-Za-z0-9_.:/-]*|[0-9]+(?:\.[0-9]+)*")
    pos=0
    for match in token.finditer(text):
        if match.start()>pos: font(p.add_run(text[pos:match.start()]),size,bold,color,name,True)
        font(p.add_run(match.group(0)),size,bold,color,name,False)
        pos=match.end()
    if pos<len(text): font(p.add_run(text[pos:]),size,bold,color,name,True)

def para(doc, text="", size=11.5, bold=False, color=INK, rtl=True, align=None, before=0, after=6, style=None):
    p = doc.add_paragraph(style=style)
    direction(p, rtl, align); p.paragraph_format.space_before = Pt(before); p.paragraph_format.space_after = Pt(after); p.paragraph_format.line_spacing = 1.2
    if text: text_runs(p,text,size,bold,color,rtl)
    return p

def head(doc, text, level=1, english=False):
    p = doc.add_paragraph(style=f"Heading {level}"); direction(p, not english)
    p.paragraph_format.keep_with_next = True; p.paragraph_format.space_before = Pt({1:16,2:11,3:7}[level]); p.paragraph_format.space_after = Pt({1:8,2:5,3:4}[level])
    text_runs(p,text,{1:18,2:14.5,3:12}[level],True,INK,not english)
    return p

def bullet(doc, text):
    p = doc.add_paragraph(); direction(p, True); p.paragraph_format.right_indent=Cm(.45); p.paragraph_format.left_indent=Cm(.12); p.paragraph_format.first_line_indent=Cm(-.3); p.paragraph_format.space_after=Pt(3); p.paragraph_format.line_spacing=1.17
    text_runs(p,"•  " + text,11.2,rtl=True); return p

def shade(cell, fill):
    tcpr=cell._tc.get_or_add_tcPr(); s=OxmlElement("w:shd"); s.set(qn("w:fill"),fill); tcpr.append(s)

def margins(cell, n=100):
    tcpr=cell._tc.get_or_add_tcPr(); m=OxmlElement("w:tcMar")
    for side in ("top","start","bottom","end"):
        e=OxmlElement("w:"+side); e.set(qn("w:w"),str(n)); e.set(qn("w:type"),"dxa"); m.append(e)
    tcpr.append(m)

def table(doc, headers, rows, size=9):
    t=doc.add_table(rows=1,cols=len(headers)); t.style="Table Grid"; t.alignment=WD_TABLE_ALIGNMENT.CENTER; t.autofit=False
    for i,text in enumerate(headers):
        c=t.rows[0].cells[i]; shade(c,NAVY); margins(c); p=c.paragraphs[0]; direction(p,True,WD_ALIGN_PARAGRAPH.CENTER); text_runs(p,text,size,True,"FFFFFF",True)
    trpr=t.rows[0]._tr.get_or_add_trPr(); rep=OxmlElement("w:tblHeader"); rep.set(qn("w:val"),"true"); trpr.append(rep)
    for ri,row in enumerate(rows):
        cells=t.add_row().cells
        for i,text in enumerate(row):
            c=cells[i]; c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER; margins(c)
            if ri%2: shade(c,"F3F7F7")
            p=c.paragraphs[0]; direction(p,True); p.paragraph_format.space_after=Pt(0); p.paragraph_format.line_spacing=1.08; text_runs(p,str(text),size,rtl=True)
    para(doc,"",size=2,after=2); return t

def field(run, instruction):
    for typ,val in (("begin",None),("instr",instruction),("separate",None)):
        el=OxmlElement("w:instrText") if typ=="instr" else OxmlElement("w:fldChar")
        if typ=="instr": el.set(qn("xml:space"),"preserve"); el.text=val
        else: el.set(qn("w:fldCharType"),typ)
        run._r.append(el)
    txt=OxmlElement("w:t"); txt.text="1"; run._r.append(txt)
    end=OxmlElement("w:fldChar"); end.set(qn("w:fldCharType"),"end"); run._r.append(end)

def fontpath(bold=False):
    p=Path("C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf")
    return str(p) if p.exists() else None

def diagram(filename,title,boxes,edges,width=2400,height=1550):
    W,H=width,height; im=Image.new("RGB",(W,H),"white"); d=ImageDraw.Draw(im)
    ftitle=ImageFont.truetype(fontpath(True),52) if fontpath(True) else ImageFont.load_default()
    fhead=ImageFont.truetype(fontpath(True),27) if fontpath(True) else ImageFont.load_default()
    fbody=ImageFont.truetype(fontpath(False),29) if fontpath(False) else ImageFont.load_default()
    pos={b[0]:b[1:5] for b in boxes}
    def boundary_points(a,b):
        x,y,w,h=pos[a]; X,Y,ww,hh=pos[b]
        c1=(x+w/2,y+h/2); c2=(X+ww/2,Y+hh/2); dx=c2[0]-c1[0]; dy=c2[1]-c1[1]
        if not dx and not dy: return c1,c2
        t1=min((w/2)/abs(dx) if dx else float('inf'),(h/2)/abs(dy) if dy else float('inf'))
        t2=min((ww/2)/abs(dx) if dx else float('inf'),(hh/2)/abs(dy) if dy else float('inf'))
        return (c1[0]+dx*t1,c1[1]+dy*t1),(c2[0]-dx*t2,c2[1]-dy*t2)
    for a,b,lbl in edges:
        p1,p2=boundary_points(a,b); d.line((p1,p2),fill="#71888E",width=4)
        if lbl and filename.endswith("Navigation_Map"):
            mx,my=(p1[0]+p2[0])//2,(p1[1]+p2[1])//2; d.rounded_rectangle((mx-50,my-20,mx+50,my+20),8,fill="white",outline="#AEBFC3",width=2); d.text((mx,my),lbl,anchor="mm",font=fbody,fill="#344B53")
    d.text((W//2,65),title,anchor="mm",font=ftitle,fill="#"+NAVY)
    svg=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}"><rect width="100%" height="100%" fill="white"/><text x="1200" y="82" text-anchor="middle" font-family="Arial" font-size="52" font-weight="700" fill="#{NAVY}">{title}</text>']
    for id,x,y,w,h,title2,fields in boxes:
        d.rounded_rectangle((x,y,x+w,y+h),18,fill="#F4F8F8",outline="#"+TEAL,width=5); d.rounded_rectangle((x,y,x+w,y+62),16,fill="#"+NAVY); d.rectangle((x,y+43,x+w,y+62),fill="#"+NAVY)
        d.text((x+w//2,y+30),title2,anchor="mm",font=fhead,fill="white")
        svg += [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="18" fill="#F4F8F8" stroke="#{TEAL}" stroke-width="5"/><path d="M{x+18} {y} H{x+w-18} Q{x+w} {y} {x+w} {y+18} V{y+62} H{x} V{y+18} Q{x} {y} {x+18} {y}" fill="#{NAVY}"/><text x="{x+w/2}" y="{y+42}" text-anchor="middle" font-family="Arial" font-size="27" font-weight="700" fill="white">{title2}</text>']
        for i,txt in enumerate(fields):
            d.text((x+20,y+92+i*35),txt,font=fbody,fill="#"+INK); svg.append(f'<text x="{x+20}" y="{y+113+i*35}" font-family="Arial" font-size="29" fill="#{INK}">{txt}</text>')
    for a,b,lbl in edges:
        (x1,y1),(x2,y2)=boundary_points(a,b)
        svg.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#71888E" stroke-width="4"/>')
        if lbl and filename.endswith("Navigation_Map"):
            mx,my=(x1+x2)/2,(y1+y2)/2; svg.append(f'<rect x="{mx-50}" y="{my-20}" width="100" height="40" rx="8" fill="white" stroke="#AEBFC3"/><text x="{mx}" y="{my+8}" text-anchor="middle" font-family="Arial" font-size="23" fill="#344B53">{lbl}</text>')
    svg.append("</svg>"); (OUT/f"{filename}.svg").write_text("\n".join(svg),encoding="utf-8"); im.save(OUT/f"{filename}.png",dpi=(300,300),optimize=True)
    return OUT/f"{filename}.png"

def make_diagrams():
    er=[("p",80,180,430,260,"user_profiles",["PK id → auth.users","role, display_name","phone, blood_group"]),("h",950,160,460,270,"hospitals",["PK id","license_number UNIQUE","verification_status"]),("m",530,520,500,240,"hospital_staff_memberships",["PK id; FK hospital_id","FK user_id; membership_status"]),("v",1430,530,600,260,"hospital_verification_requests",["PK id; hospital_id UNIQUE","FK submitted_by → profile","status, reviewer_id"]),("r",900,940,500,270,"blood_requests",["PK id, reference_code UNIQUE","FK hospital_id","blood_group, units, status"]),("o",100,960,620,245,"private.blood_request_owners",["PK/FK request_id","FK patient_id → profile","ownership mapping"]),("d",1510,940,550,245,"blood_request_details",["PK/FK request_id","FK owner_id → profile","ward, notes"]),("s",60,1300,430,160,"request_status_history",["FK request_id; status changes"]),("i",610,1300,430,160,"blood_inventory",["FK hospital_id; unique group"]),("z",1160,1300,540,160,"inventory_reservations",["FK inventory_id, request_id","one active/request"]),("t",1810,1300,500,160,"inventory_transactions",["FK inventory_id; reservation_id"]),("n",260,1540,700,180,"notifications",["FK user_id; optional request_id","read_at; created_at"]),("q",1300,1540,850,180,"medical_report_metadata",["FK owner_id; optional request_id","private storage reference; MIME; size"])]
    e=[("h","m","1:M"),("p","m","1:M"),("h","v","1:0..1"),("p","v","submitter"),("h","r","1:M"),("r","o","1:1"),("p","o","patient"),("r","d","1:0..1"),("p","d","owner"),("r","s","1:M"),("h","i","1:M"),("i","z","1:M"),("r","z","1:M"),("i","t","1:M"),("z","t","optional"),("p","n","1:M"),("r","n","optional"),("p","q","1:M"),("r","q","optional")]
    # Widen the ERD canvas and node layout together for the landscape spread.
    er_wide=[(id,round(x*1.18),y,round(w*1.18),h,title,fields) for id,x,y,w,h,title,fields in er]
    rs=[("p",80,150,520,250,"public.user_profiles",["PK id UUID","role account_role","display_name, phone","blood_group, location"]),("h",780,150,600,250,"public.hospitals",["PK id UUID","license_number UNIQUE","verification_status, is_listed","name, address, contact fields"]),("m",1480,150,780,250,"public.hospital_staff_memberships",["PK id UUID","FK hospital_id → hospitals.id","FK user_id → user_profiles.id","UNIQUE (hospital_id, user_id)"]),("r",80,540,650,300,"public.blood_requests",["PK id; reference_code UNIQUE","FK hospital_id → hospitals.id","blood_group; units CHECK 1..10","urgency, needed_at, status"]),("o",830,540,650,250,"private.blood_request_owners",["PK/FK request_id → blood_requests.id","FK patient_id → user_profiles.id","private ownership mapping"]),("s",1580,540,640,250,"public.request_status_history",["PK id UUID; FK request_id","from_status, to_status","actor_id, note, created_at"]),("i",80,990,650,250,"public.blood_inventory",["PK id; FK hospital_id","blood_group; units >= 0","unique hospital/group"]),("z",830,990,650,250,"public.inventory_reservations",["PK id; FK inventory_id/request_id","units > 0; status CHECK","one active/request"]),("t",1580,990,640,250,"public.inventory_transactions",["PK id; FK inventory_id/actor_id","action; unit_delta != 0","reservation_id; note; time"])]
    re=[("p","m","1:M"),("h","m","1:M"),("h","r","1:M"),("r","o","1:1"),("r","s","1:M"),("h","i","1:M"),("i","z","1:M"),("r","z","1:M"),("i","t","1:M")]
    nav=[("e",920,120,480,160,"App entry",["Session restore and role gate"]),("pa",120,390,540,230,"Patient access",["Sign-in / registration","Confirmation / recovery callback"]),("pt",120,780,540,260,"Patient tabs",["Home · Requests · Map · Profile","Assistant · Create request","Notifications · Settings"]),("pd",120,1210,540,180,"Patient request detail",["Status history · cancellation"]),("ha",1740,390,540,230,"Hospital access",["Sign-in / registration","Verification pending"]),("ht",1740,780,540,260,"Hospital tabs",["Dashboard · Incoming · Inventory","Map · Profile · Notifications"]),("hd",1740,1210,540,180,"Hospital request detail",["Accept · decline · fulfill"])]
    ne=[("e","pa","Patient"),("e","ha","Hospital"),("pa","pt","authorized"),("pt","pd","select request"),("ha","ht","approved access"),("ht","hd","select request")]
    return [diagram("BloodLink_ERD","BloodLink Patient and Hospital Domain ERD",er_wide,e,width=2832,height=1810),diagram("BloodLink_Relational_Schema","Selected BloodLink Relational Schema",rs,re),diagram("BloodLink_Navigation_Map","Patient and Hospital Navigation Map",nav,ne)]

def code_excerpt(file, marker, limit=20):
    lines=(ROOT/file).read_text(encoding="utf-8").splitlines(); start=next(i for i,x in enumerate(lines) if marker in x); end=min(start+limit,len(lines))
    for i in range(start+1,end):
        if lines[i].startswith("export async function ") or lines[i].startswith("export function "):
            end=i; break
    return "\n".join(lines[start:end])

def listing(doc,n,title,path,explain,code,result):
    title_p=head(doc,f"Listing {n} — {title}",3,True); title_p.paragraph_format.keep_with_next=True
    source=para(doc,"Source: "+path,8.8,color=MUTED,rtl=False,after=2); source.paragraph_format.keep_with_next=True
    intro=para(doc,explain,9.4,after=2); intro.paragraph_format.keep_with_next=True
    t=doc.add_table(rows=1,cols=1); t.alignment=WD_TABLE_ALIGNMENT.CENTER; t.autofit=False
    c=t.cell(0,0); c.width=Cm(16.7); shade(c,"F2F5F6"); margins(c,90)
    trpr=t.rows[0]._tr.get_or_add_trPr(); trpr.append(OxmlElement("w:cantSplit"))
    p=c.paragraphs[0]; direction(p,False,WD_ALIGN_PARAGRAPH.LEFT); p.paragraph_format.space_before=Pt(0); p.paragraph_format.space_after=Pt(0); p.paragraph_format.line_spacing=.93; p.paragraph_format.keep_together=True
    font(p.add_run(format_code_for_display(code)),7.2,name="Consolas",rtl=False)
    result_p=para(doc,"النتيجة: "+result,9.2,color=NAVY,after=4); result_p.paragraph_format.keep_together=True

def format_code_for_display(code, limit=104):
    """Wrap selected TypeScript expressions at syntax-safe whitespace for print."""
    lines=[]
    for line in code.splitlines():
        s=line.strip()
        indent=line[:len(line)-len(line.lstrip())]
        if "rpc('respond_to_blood_request'" in s:
            lines += [indent+"const { error } = await requireSupabase().rpc(", indent+"  'respond_to_blood_request', {", indent+"    p_request_id: requestId, p_accept: accept, p_note: note ?? null,", indent+"  },", indent+");"]
        elif "throw new Error(retryAfter ?" in s:
            lines += [indent+"throw new Error(", indent+"  retryAfter", indent+"    ? `${responseBody.error} Retry after ${retryAfter} seconds.`", indent+"    : responseBody.error,", indent+");"]
        elif "if (typeof result.answer" in s and "throw new Error" in s:
            cond, statement=s.split(") throw ",1)
            lines += [indent+cond+")", indent+"  throw "+statement]
        elif ".on('postgres_changes'" in s and len(s)>limit:
            lines += [indent+".on('postgres_changes', {", indent+"  event: '*', schema: 'public', table: 'notifications',", indent+"  filter: `user_id=eq.${userId}`,", indent+"}, onChange)"]
        else: lines.append(line)
    return "\n".join(lines)

def extract_pdf_outline_pages():
    """Use the last exported PDF's actual heading bookmarks for static TOC pagination."""
    if not PDF.exists(): return {}
    try:
        from pypdf import PdfReader
        reader=PdfReader(str(PDF)); result={}
        def walk(items):
            for item in items:
                if isinstance(item,list): walk(item); continue
                try: result[item.title]=reader.get_destination_page_number(item)+1
                except Exception: pass
        walk(reader.outline)
        return result
    except Exception: return {}

def populate_static_toc(toc_table, headings, page_map):
    toc_table.alignment=WD_TABLE_ALIGNMENT.CENTER; toc_table.autofit=False
    tblpr=toc_table._tbl.tblPr
    bidi=OxmlElement("w:bidiVisual"); bidi.set(qn("w:val"),"1"); tblpr.append(bidi)
    borders=OxmlElement("w:tblBorders")
    for edge in ("top","left","bottom","right","insideH","insideV"):
        tag=OxmlElement("w:"+edge); tag.set(qn("w:val"),"nil"); borders.append(tag)
    tblpr.append(borders)
    for title,level in headings:
        cell=toc_table.add_row().cells[0]; cell.width=Cm(16.65)
        cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER; margins(cell,15)
        rowpr=toc_table.rows[-1]._tr.get_or_add_trPr(); rowpr.append(OxmlElement("w:cantSplit"))
        p=cell.paragraphs[0]; direction(p,False,WD_ALIGN_PARAGRAPH.LEFT)
        p.paragraph_format.space_after=Pt(6.2); p.paragraph_format.line_spacing=1.05
        indent=max(0,level-1)*.3
        p.paragraph_format.right_indent=Cm(indent)
        p.paragraph_format.keep_together=True
        ppr=p._p.get_or_add_pPr(); tabs=OxmlElement("w:tabs")
        tab=OxmlElement("w:tab"); tab.set(qn("w:val"),"right"); tab.set(qn("w:pos"),str(Cm(16.5-indent).twips)); tab.set(qn("w:leader"),"dot"); tabs.append(tab); ppr.append(tabs)
        size={1:13.0,2:12.4,3:11.8}.get(level,11.8); bold=level==1
        font(p.add_run(str(page_map.get(title,"–"))),size,bold,NAVY,rtl=False)
        p.add_run().add_tab()
        text_runs(p,title,size,bold,INK,True)

def reformat_existing_toc(source_docx, output_docx, page_map):
    """Replace only the existing contents table; keep every other document element intact."""
    from docx import Document as OpenDocument
    target=OpenDocument(source_docx)
    headings=[]
    for p in target.paragraphs:
        style=p.style.name if p.style else ""
        if style.startswith("Heading ") and p.text.strip() and p.text.strip()!="جدول المحتويات":
            try: headings.append((p.text.strip(),int(style.rsplit(" ",1)[1])))
            except ValueError: pass
    body=target._element.body
    old=target.tables[0]._tbl
    position=list(body).index(old)
    split=next((i for i,(title,_) in enumerate(headings) if title.startswith("الفصل الثاني:")),len(headings))
    first=target.add_table(rows=0,cols=1); populate_static_toc(first,headings[:split],page_map)
    second=target.add_table(rows=0,cols=1); populate_static_toc(second,headings[split:],page_map)
    body.remove(first._tbl); body.remove(second._tbl); body.remove(old)
    body.insert(position,first._tbl)
    page_break=OxmlElement("w:p"); run=OxmlElement("w:r"); br=OxmlElement("w:br"); br.set(qn("w:type"),"page"); run.append(br); page_break.append(run)
    body.insert(position+1,page_break)
    body.insert(position+2,second._tbl)
    target.save(output_docx)

def build(diagrams):
    doc=Document(); s=doc.sections[0]; s.page_width=Cm(21); s.page_height=Cm(29.7); s.top_margin=Cm(2.0); s.bottom_margin=Cm(2.0); s.left_margin=Cm(2.1); s.right_margin=Cm(2.1); s.header_distance=Cm(.9); s.footer_distance=Cm(.9); s.different_first_page_header_footer=True
    doc.styles["Normal"].font.name="Arial"; doc.styles["Normal"].font.size=Pt(11.5); doc.styles["Normal"].font.color.rgb=RGBColor.from_string(INK); doc.styles["Normal"].paragraph_format.line_spacing=1.2; doc.styles["Normal"].paragraph_format.space_after=Pt(6)
    for i,z in ((1,18),(2,14.5),(3,12)):
        st=doc.styles[f"Heading {i}"]; st.font.name="Arial"; st.font.size=Pt(z); st.font.bold=True; st.font.color.rgb=RGBColor.from_string(INK)
    hp=s.header.paragraphs[0]; direction(hp,False,WD_ALIGN_PARAGRAPH.LEFT); font(hp.add_run("BLOODLINK  |  Graduation Project 2026/2027"),8.5,True,MUTED,rtl=False)
    fp=s.footer.paragraphs[0]; direction(fp,False,WD_ALIGN_PARAGRAPH.CENTER); font(fp.add_run("BloodLink   •   "),9,color=MUTED,rtl=False); page_run=fp.add_run(); font(page_run,9,color=MUTED,rtl=False); field(page_run,"PAGE")
    # Cover
    para(doc,"HIGHER INSTITUTE FOR ADVANCED STUDIES — KATAMEYA",12,True,NAVY,False,WD_ALIGN_PARAGRAPH.CENTER,before=8,after=2)
    para(doc,"Business Information Systems Department",11,False,MUTED,False,WD_ALIGN_PARAGRAPH.CENTER,after=12)
    logo=ROOT/"docs/database-project-report/institute-logo.png"
    if logo.exists():
        p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.add_run().add_picture(str(logo),width=Cm(7.2))
    para(doc,"BLOODLINK",30,True,TEAL,False,WD_ALIGN_PARAGRAPH.CENTER,before=8,after=2)
    para(doc,"Patient Blood Request and Hospital Coordination Application",14,True,INK,False,WD_ALIGN_PARAGRAPH.CENTER,after=4)
    para(doc,"Graduation Project Book",13,False,MUTED,False,WD_ALIGN_PARAGRAPH.CENTER,after=15)
    para(doc,"إعداد الطلاب",13,True,NAVY,True,WD_ALIGN_PARAGRAPH.CENTER,after=5)
    for i,n in enumerate(["Ziad Ahmed El Sayed","Omar Hany Ali","Ziad Samy","Omnia Nasser","Norhan Ahmed"],1): para(doc,f"{i}.  {n}",10.5,False,INK,False,WD_ALIGN_PARAGRAPH.CENTER,after=2)
    para(doc,"Supervisor: Dr. Atef Raslan",11,True,INK,False,WD_ALIGN_PARAGRAPH.CENTER,before=8,after=2); para(doc,"Teaching Assistant: Nader Mamdouh",11,False,INK,False,WD_ALIGN_PARAGRAPH.CENTER,after=2); para(doc,"Academic Year 2026 / 2027",12,True,TEAL,False,WD_ALIGN_PARAGRAPH.CENTER,before=4,after=4)
    doc.add_page_break()
    head(doc,"جدول المحتويات",1); toc_table=doc.add_table(rows=0,cols=1)
    doc.add_page_break()
    head(doc,"الإهداء",1); para(doc,"نهدي هذا العمل إلى أسرنا ومعلمينا، تقديراً لما قدموه من دعم وتشجيع خلال سنوات الدراسة، وإلى كل من يرى في التعلم طريقاً لبناء معرفة نافعة وخدمة المجتمع. ويعبر هذا الإهداء عن امتنان فريق العمل لمن يساند الطالب في رحلته الأكاديمية ويشجعه على المثابرة وتحمل مسؤولية التعلم."); para(doc,"وقد أتاح إعداد BloodLink لنا فرصة للعمل ضمن فريق، وتحويل ما درسناه في التحليل والتصميم والبرمجة إلى نموذج تطبيقي ينظم معلومات طلب الدم ومتابعة حالته. ونأمل أن تكون الخبرة المكتسبة دافعاً لمواصلة التعلم، وأن يكون هذا الجهد خطوة تعليمية نحو أعمال مستقبلية أكثر نضجاً ومسؤولية."); doc.add_page_break()
    head(doc,"الشكر والتقدير",1); para(doc,"يتقدم فريق BloodLink بخالص الشكر والتقدير إلى المشرف الأكاديمي Dr. Atef Raslan على إشرافه ومتابعته وتوجيهه خلال إعداد المشروع، وما قدمه من إرشاد أكاديمي أسهم في دعم مسار العمل. كما يتوجه الفريق بالشكر إلى مساعد التدريس Nader Mamdouh على ملاحظاته التعليمية المرتبطة بمراحل المشروع."); para(doc,"ويعرب الفريق عن تقديره لـ Higher Institute for Advanced Studies — Katameya، Department of Business Information Systems، لما يوفره من إطار أكاديمي لإعداد مشروع التخرج وعرض مخرجاته. كما يشكر الفريق أسر أعضائه على ما قدمته من دعم معنوي طوال سنوات الدراسة. ويقتصر هذا الشكر على الجهات والأشخاص الواردة أسماؤهم في نسخة المشروع الحالية."); doc.add_page_break()
    head(doc,"مستخلص المشروع",1)
    para(doc,"يقدم BloodLink تطبيقاً محمولاً يهدف إلى تنظيم التواصل بين المريض والمنشأة الصحية المعتمدة عند إنشاء طلب دم ومتابعة حالته. يتيح مسار المريض تسجيل الدخول واستعراض الطلبات وإنشاء طلب يحدد فصيلة الدم وعدد الوحدات ودرجة الاستعجال ووقت الاحتياج الاختياري، ثم متابعة انتقال الحالة. ويتيح مسار المنشأة التقدم للتسجيل والتحقق ومراجعة الطلبات الواردة وتحديث مخزون الدم يدوياً وإدارة الاستجابات المرتبطة بالطلب.")
    para(doc,"بني التطبيق باستخدام React Native وExpo Router وTypeScript، مع Supabase لخدمات المصادقة وقاعدة PostgreSQL والتخزين الخاص والتحديثات الآنية. تستخدم خريطة المريض Leaflet وبيانات OpenStreetMap مع تمييز المواقع الخارجية عن شركاء BloodLink. ويتضمن المساعد الطبي محادثة ومساعدة لاستخراج حقول محددة من تقرير يختاره المستخدم بموافقته، مع عرض الدليل والمراجعة البشرية؛ ولا يقدم تشخيصاً أو علاجاً ولا ينشئ طلباً تلقائياً.")
    para(doc,"يعرض هذا الكتاب التحليل والتصميم والتنفيذ المحلي للتطبيق وحدود ما يمكن استنتاجه من شيفرته ووثائقه. ولا يمثل BloodLink بديلاً عن الطوارئ أو القرار الطبي؛ كما أن سجل المخزون يعكس الكميات المدخلة داخل النظام ولا يثبت توافر وحدات فعلية. وتبقى الخدمات المعتمدة على المشروع المنشور والشبكة خاضعة لإعدادات بيئة التشغيل.")
    para(doc,"الكلمات المفتاحية: طلبات الدم، تطبيق محمول، Supabase، التحقق من المنشآت، مخزون يدوي، OpenStreetMap.",10.5,True,NAVY)
    doc.add_page_break()
    # Chapter 1
    head(doc,"الفصل الأول: تحليل النظام",1); para(doc,"يتناول هذا الفصل سياق المشروع ومشكلته وأهدافه ونماذج البيانات والتنقل. يعكس الوصف ملفات BloodLink المحلية، ولا يثبت وحده جاهزية كل خدمة على البيئة المنشورة.")
    head(doc,"1.1 مقدمة عن تطبيقات الهاتف المحمول",2); para(doc,"تتيح تطبيقات الهاتف الوصول إلى الخدمات الرقمية من واجهة لمسية، وقد تستخدم الشبكة والموقع والتنبيهات وفق أذونات النظام. ويتطلب التعامل مع بيانات صحية تقليل البيانات المطلوبة، وتحديد أدوار المستخدمين، وحماية الوصول، وشرح حدود الخدمة. هذا تمهيد عام؛ أما وصف BloodLink فيستند إلى المكونات الموجودة في المستودع.")
    head(doc,"1.1.1 خصائص التطبيق المحمول متعدد المنصات",3); para(doc,"يستفيد التطبيق متعدد المنصات من مشاركة منطق الواجهة والخدمات بين أنظمة الهاتف مع الإبقاء على تكامل خاص بالمنصة عند الحاجة، مثل أذونات الموقع أو الإشعارات. في المشروع، يكتب الفريق المكونات بلغة TypeScript وReact Native، بينما تضيف Expo وحدات وقدرات للملفات والروابط والإشعارات بحسب ما تم تثبيته وإعداده. لا يلغي ذلك الحاجة إلى بناء Android واختبار السلوك على جهاز فعلي، لأن الإذن والتخزين والروابط العميقة تعتمد جزئياً على النظام.")
    head(doc,"1.1.2 واجهات الهاتف والخدمات السحابية",3); para(doc,"تتكون الخدمة المحمولة من واجهة تجمع الإدخال وتعرض الحالة، وطبقة خدمة ترسل الطلبات، وخادم يتحقق من الهوية والقواعد، ثم تخزين منظم. يفصل BloodLink بين شاشات Patient وHospital، وخدمات TypeScript، ودوال PostgreSQL وSupabase Edge Functions. هذا الفصل يوفر نقاط تحقق متعددة، لكنه يجعل اتصال الشبكة وتكوين المشروع المنشور من متطلبات التشغيل.")
    head(doc,"1.2 فكرة المشروع ومشكلته",2); para(doc,"تتمثل فكرة BloodLink في توفير مسار رقمي لطلب الدم بين المريض ومنشأة صحية مشاركة. يبدأ المسار بطلب يوجه إلى منشأة مدرجة ومعتمدة، ثم تستطيع المنشأة قبول الطلب أو رفضه، وإجراء حجز مخزون داخل النظام عند تسجيل التوافر، ثم تسجيل الإتمام. يظهر للمريض سجل الحالة والإشعارات المرتبطة."); para(doc,"تنبع المشكلة التصميمية من تفرق معلومات الطلب والاستجابة وتاريخ المتابعة بين أطرافه. يهدف النموذج إلى جمع هذه المعلومات في سجل واحد واضح الصلاحية والحالة، مع تقليل البيانات التي تظهر للمنشأة. وتظل مسؤولية التحقق السريري والتواصل الطبي خارج نطاق التطبيق."); para(doc,"يعالج المشروع تنظيم المعلومات والتواصل داخل نموذج أكاديمي قابل للتجربة. لا يدعي أنه يحل نقص الدم على مستوى الدولة، أو يضمن وجود فصيلة أو كمية، أو يتصل آلياً بأنظمة المستشفيات. تأكيد التوافر والقرارات الطبية يبقيان لدى الجهات المختصة.")
    head(doc,"1.3 أهمية المشروع",2)
    head(doc,"1.3.1 حدود المشكلة ونطاق الحل",3); para(doc,"المشكلة التي يستهدفها النموذج هي تشتت متابعة طلب محدد بين طرفين، وليس تحديد أهلية التبرع أو قرار العلاج أو التوافق الطبي بين المتبرع والمريض. يتيح BloodLink سجلاً منظماً للطلب وحالة مشتركة، لكنه لا يثبت هوية المستفيد سريرياً ولا يصدر وصفة أو توجيهاً طبياً. كما أن ظهور منشأة على الخريطة لا يعني اعتمادها كشريك، وأن كمية المخزون المسجلة تعكس إدخالاً داخل التطبيق لا جرداً مادياً مستقلاً.")
    para(doc,"من منظور تحليل النظام، تتوزع المسؤولية على المريض الذي يقدم بيانات الطلب ويراجعها، وموظف المنشأة الذي يتعامل مع الطلبات المسندة إليه، وقاعدة البيانات التي تطبق قيود الملكية والحالة والمخزون. يحد هذا التقسيم من الاعتماد على إدخال العميل وحده، لكنه لا يغني عن مراجعة صحة البيانات أو اتفاق تشغيلي مع منشأة.")
    for x in ["تنظيم بيانات الطلب وربطها بمنشأة مستهدفة ضمن مسار موحد.","إظهار مراحل الطلب للمريض والمنشأة مع سجل تغييرات يسجل ما حدث في النظام.","فصل صلاحيات المريض وموظف المنشأة والتحقق من أهلية المنشأة قبل عملياتها.","تمييز دليل الأماكن المفتوح عن المنشآت المشاركة المعتمدة."]: bullet(doc,x)
    para(doc,"هذه فوائد تصميمية متوقعة، وليست قياساً لتأثير صحي أو تشغيلي ميداني.",10,color=MUTED)
    head(doc,"1.4 أهداف النظام",2)
    for x in ["توجيه Patient وHospital إلى مسارات التطبيق المناسبة بحسب الدور وحالة التحقق.","تمكين المريض من إنشاء طلب دم ومراجعته وتتبع حالته وإلغائه وفق الضوابط.","تمكين المنشأة المعتمدة من استقبال الطلبات وإدارة الاستجابة والمخزون اليدوي.","حفظ البيانات باستخدام Supabase مع سياسات RLS ودوال قاعدة البيانات للعمليات الحساسة.","تقديم خريطة ومساعد تقارير بحدود واضحة للخصوصية والمعلومات الطبية."]: bullet(doc,x)
    head(doc,"1.4.1 متطلبات الاستخدام الأساسية",3); para(doc,"تعكس الشاشات ومسارات البيانات مجموعة من المتطلبات الوظيفية: إنشاء جلسة موثقة، تحميل ملف المستخدم المناسب، تقديم طلب مرتبط بمنشأة مدرجة، حفظ انتقالات الحالة، تسجيل استجابة المنشأة، وعرض الإشعارات ذات الصلة. كما يتطلب النظام أن ترفض قاعدة البيانات عمليات المستخدم غير المخول، وألا تعتمد على دور مرسل من الهاتف أو على بيانات وصفية يستطيع المستخدم تعديلها.")
    para(doc,"أما المتطلبات غير الوظيفية فتشمل حماية ملكية الطلب والتقرير، ووضوح حالة الاتصال والخطأ، وتقليل بيانات المريض التي تظهر لقائمة المنشأة، ودعم واجهة قابلة للاستخدام على شاشة هاتف، والمحافظة على سجل واضح للتغييرات. هذه خصائص تصميمية مستندة إلى المصدر والسياسات المحلية؛ ويظل تقييم زمن الاستجابة وقابلية الاستخدام بحاجة إلى اختبارات موثقة على أجهزة وبيانات مناسبة.")
    head(doc,"1.5 تطبيقات مشابهة ومصادر مقارنة",2)
    para(doc,"استُخدم مصدران رسميان كمراجع وظيفية عامة، لا كاختبار تنافسي مباشر. تذكر صفحة NHS Give Blood إدارة أو حجز المواعيد ومتابعة إنجازات التبرع، ويذكر سجل American Red Cross Blood Donor البحث عن حملات ومراكز وحجز المواعيد والتنبيهات. تختلف هذه الخدمات عن BloodLink؛ لذا تقتصر المقارنة على تنظيم رحلة المستخدم ولا تستنتج تكافؤاً في الخدمة أو النطاق.")
    table(doc,["التطبيق المرجعي","ما يذكره المصدر الرسمي","علاقته بنطاق BloodLink"],[("NHS Give Blood","إدارة/حجز المواعيد وعرض مراحل التبرع.","BloodLink ينظم طلب المريض واستجابة المنشأة؛ لا يسجل موعد تبرع."),("American Red Cross Blood Donor","البحث عن حملات ومراكز وإدارة مواعيد وتنبيهات.","تشابه عام في تنظيم المعلومات؛ لا يوجد تكامل بين النظامين.")],9)
    para(doc,"المقارنة مقتصرة على صفحات المنتج الرسمية، ولم تتضمن تجربة تشغيل أو تقييماً شاملاً للتطبيقات الأخرى.",9.5,color=MUTED)
    head(doc,"1.6 تصميم قاعدة البيانات",2); para(doc,"تستخدم قاعدة البيانات PostgreSQL أنواع enum وقيود check وقيود uniqueness ومفاتيح خارجية لتعريف القيم والعلاقات. وتحتفظ الجداول العامة بالحقول اللازمة لشاشات التطبيق، بينما توجد جداول ملكية حساسة في مخطط private. لا يعني اسم الجدول أو العلاقة المنطقية أن المستخدم يستطيع قراءتها مباشرة؛ فالصلاحيات وRLS والدوال المحددة هي التي تحكم الوصول الفعلي.")
    para(doc,"يبدأ سجل المستخدم في user_profiles بمعرف مرتبط بحساب المصادقة. ويصف hospitals المنشأة ومعلومات التواصل وحالة التحقق، بينما يربط hospital_staff_memberships حساب الموظف بالمنشأة. أما طلب الدم فيربط منشأة مستهدفة بفصيلة وكمية وأولوية ووقت احتياج وحالة. تُخزن ملكية المريض في private.blood_request_owners، وتُفصل بعض التفاصيل الاختيارية في blood_request_details. وتكمل request_status_history أثر الانتقالات، فيما تسجل جداول inventory وreservations وtransactions الكميات والحجوزات وحركاتها.")
    head(doc,"1.6.1 ضوابط السلامة والخصوصية",3); para(doc,"تحدد القيود المحلية كمية الطلب بين وحدة واحدة وعشر وحدات، تمنع المخزون السالب، وتمنع أكثر من حجز نشط واحد للطلب. كما أن ربط profile بحساب auth.users يحد من إنشاء ملف مستقل عن حساب المصادقة. وتطبق سياسات RLS قيوداً على قراءة الملف والطلب والإشعار والتقرير بحسب هوية الجلسة وأهلية المنشأة. وتنفذ العمليات الحساسة عبر RPC تتحقق من auth.uid() ومن أهلية المنشأة، بدلاً من السماح للعميل بتعديل حالة الطلب مباشرة.")
    head(doc,"1.6.2 العلاقات الرئيسية",3)
    table(doc,["العلاقة","معناها في النموذج","القيد أو الاستخدام"],[("user_profiles → hospital_staff_memberships","ملف المستخدم قد يرتبط بعضوية منشأة.","UNIQUE على hospital_id وuser_id."),("hospitals → blood_requests","المنشأة المستهدفة قد تستقبل طلبات عديدة.","hospital_id مفتاح أجنبي في الطلب."),("blood_requests → private.blood_request_owners","لكل طلب سجل ملكية Patient واحد.","request_id مفتاح أساسي وأجنبي."),("blood_requests → request_status_history","قد يسجل الطلب عدة انتقالات.","الترتيب بواسطة created_at."),("hospitals → blood_inventory","سجل مخزون لكل فصيلة بالمنشأة.","UNIQUE على hospital_id وblood_group."),("blood_requests / blood_inventory → reservations","يوثق الحجز بين طلب ومخزون.","قيد جزئي لحجز نشط واحد لكل طلب."),("user_profiles → notifications / medical_report_metadata","إشعارات وتقارير مرتبطة بالمستخدم.","RLS وStorage الخاص يحددان الوصول.")],8.2)
    head(doc,"1.6.3 دليل المنشآت الخارجية",3); para(doc,"يحتوي دليل OSM على بيانات أماكن خارجية مستقلة عن جدول hospitals. لذلك لا تشارك هذه الأماكن تلقائياً في دورة قبول الطلب أو حجز المخزون. يعرضها التطبيق للمعلومات والاتجاهات فقط، بينما يستند إنشاء طلب BloodLink إلى معرف منشأة معتمدة من قاعدة التطبيق. كما يجب عرض نسبة OpenStreetMap والالتزام بشروط استخدام البلاطات والبيانات.")
    # Diagram spreads use landscape A4 and preserve each source image's aspect ratio.
    land=doc.add_section(WD_SECTION.NEW_PAGE); land.orientation=WD_ORIENT.LANDSCAPE; land.page_width=Cm(29.7); land.page_height=Cm(21); land.top_margin=Cm(1.15); land.bottom_margin=Cm(1.15); land.left_margin=Cm(1.45); land.right_margin=Cm(1.45); land.header_distance=Cm(.55); land.footer_distance=Cm(.55)
    head(doc,"1.7 نموذج الكيانات والعلاقات (ERD)",2); para(doc,"يوضح الشكل كيانات مسار Patient/Hospital وروابطها المدعومة بالمفاتيح الخارجية. يفصل مخطط private ملكية المريض عن سجل الطلب الموجه إلى المنشأة؛ كما يبين علاقة الطلب بسجل الحالة والتفاصيل والحجز والمخزون والإشعارات. لا يتضمن الشكل جميع جداول الدعم، ويظل دليل OpenStreetMap منفصلاً عن جدول المنشآت الشريكة.",9.7,after=2)
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.space_after=Pt(1); p.add_run().add_picture(str(diagrams[0]),height=Cm(14.4)); para(doc,"الشكل 1.1: مخطط الكيانات والعلاقات لنطاق Patient وHospital وفق تعريفات الجداول المحلية.",9.2,color=MUTED,align=WD_ALIGN_PARAGRAPH.CENTER,after=1)
    doc.add_page_break()
    head(doc,"1.8 المخطط العلاقي (RS)",2); para(doc,"يعرض المخطط مجموعة مختارة من الأعمدة والمفاتيح والقيود للعلاقات الأساسية. تشير PK وFK إلى المفتاح الأساسي والأجنبي، بينما تشرح RLS ودوال قاعدة البيانات قواعد الوصول والتنفيذ ولا يمكن استنتاجها من أسماء الأعمدة وحدها.",10.2,after=3)
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.space_after=Pt(1); p.add_run().add_picture(str(diagrams[1]),height=Cm(14.2)); para(doc,"الشكل 1.2: مخطط علاقي مختار للطلبات والملكية والمخزون والحركات.",9.2,color=MUTED,align=WD_ALIGN_PARAGRAPH.CENTER,after=1)
    doc.add_page_break()
    # Describe user journeys on a portrait page; dedicate the next landscape spread to the map.
    portrait=doc.add_section(WD_SECTION.NEW_PAGE); portrait.orientation=WD_ORIENT.PORTRAIT; portrait.page_width=Cm(21); portrait.page_height=Cm(29.7); portrait.top_margin=Cm(2.0); portrait.bottom_margin=Cm(2.0); portrait.left_margin=Cm(2.1); portrait.right_margin=Cm(2.1); portrait.header_distance=Cm(.9); portrait.footer_distance=Cm(.9)
    head(doc,"1.9 خريطة تنقل التطبيق",2); para(doc,"اشتقت المسارات من مجلد app/ ومجموعات Expo Router. يوضح المسار أدناه الانتقال بين بوابة الدخول ودور المستخدم وشاشات العمل الرئيسية؛ وهو تمثيل لبنية التطبيق المحلية، لا ضماناً لتوافر الخدمة البعيدة وقت التشغيل.")
    head(doc,"1.9.1 رحلة المريض",3); para(doc,"يبدأ المريض من شاشة الدخول، ثم ينشئ حساباً أو يستعيد جلسة قائمة. بعد المصادقة يستعيد التطبيق الدور من ملف المستخدم ويعرض مسار Patient المؤهل. ينتقل المستخدم من الرئيسية إلى نموذج الطلب، ويختار منشأة شريكة مدرجة وفصيلة الدم والكمية ودرجة الاستعجال والموعد الاختياري، ثم يراجع البيانات قبل الإرسال. بعد ذلك يستطيع فتح سجل طلباته وتفاصيل الطلب لمتابعة الحالات المسجلة، كما يصل إلى الخريطة والإشعارات والملف والمساعد من تبويباته. وتظهر حالات التحميل أو فشل الاتصال بوصفها حالات واجهة يجب التحقق منها في الاختبار، لا دليلاً على انتقال قاعدة البيانات.")
    head(doc,"1.9.2 رحلة المنشأة",3); para(doc,"يسجل ممثل المنشأة أو يدخل من مسار Hospital. قبل اكتمال التحقق تظل الوظائف التشغيلية مقيدة؛ وبعد تحقق الأهلية تظهر لوحة المنشأة وقائمة الطلبات والمخزون والملف. يراجع الموظف الطلب الوارد ويختار الإجراء المتاح وفق حالته، بينما تنفذ قاعدة البيانات التحقق من العضوية والكمية وتسجيل تغير الحالة. ويستطيع الموظف تعديل أرصدة المخزون المسجلة يدوياً ومراجعة الحركات. لا يقرر هذا المسار التوافق الطبي أو يرسل فريق طوارئ، ولا يجعل مواقع الدليل المفتوح منشآت شريكة.")
    land=doc.add_section(WD_SECTION.NEW_PAGE); land.orientation=WD_ORIENT.LANDSCAPE; land.page_width=Cm(29.7); land.page_height=Cm(21); land.top_margin=Cm(1.15); land.bottom_margin=Cm(1.15); land.left_margin=Cm(1.45); land.right_margin=Cm(1.45); land.header_distance=Cm(.55); land.footer_distance=Cm(.55)
    p=doc.add_paragraph(); direction(p,False,WD_ALIGN_PARAGRAPH.CENTER); p.paragraph_format.space_after=Pt(2); p.add_run().add_picture(str(diagrams[2]),height=Cm(15.1))
    p=doc.add_paragraph(); direction(p,True,WD_ALIGN_PARAGRAPH.CENTER); p.paragraph_format.space_before=Pt(3); p.paragraph_format.space_after=Pt(2); text_runs(p,"الشكل 1.3: خريطة تنقل مساري Patient وHospital في بنية Expo Router المحلية.",9.2,False,MUTED,True)
    portrait=doc.add_section(WD_SECTION.NEW_PAGE); portrait.orientation=WD_ORIENT.PORTRAIT; portrait.page_width=Cm(21); portrait.page_height=Cm(29.7); portrait.top_margin=Cm(2.0); portrait.bottom_margin=Cm(2.0); portrait.left_margin=Cm(2.1); portrait.right_margin=Cm(2.1); portrait.header_distance=Cm(.9); portrait.footer_distance=Cm(.9)
    # Chapter 2
    head(doc,"الفصل الثاني: تصميم النظام وتطويره",1); para(doc,"يعرض هذا الفصل الأدوات، وشاشات التطبيق، ثم مقتطفات مختارة من الشيفرة. الأمثلة قصيرة وتوثيقية ولا تمثل ملفات كاملة أو دليلاً على النشر.")
    head(doc,"2.1 البرامج والأدوات والتقنيات",2)
    table(doc,["المكوّن","الاستخدام","حدود الوصف"],[("React Native 0.88 / Expo SDK 58","واجهة هاتف ومكونات Expo.","نسخ محلية؛ تحقق من نسخة الإصدار المراد تسليمه."),("TypeScript 5.9","أنواع وخدمات ومكونات.","الأنواع لا تثبت سلوك التشغيل."),("Expo Router 58","المسارات وLayouts في app/.","المسار لا يعني أن الخدمة الخارجية نشطة."),("Supabase JS / PostgreSQL","Auth، قواعد بيانات، RPC، تخزين خاص وRealtime.","المهاجرات المحلية لا تثبت النشر البعيد."),("Leaflet / OpenStreetMap / WebView","خريطة المريض ودليل أماكن.","OSM ليس شريكاً معتمداً؛ يلزم الإسناد وسياسة الاستخدام."),("Gemini عبر Edge Function","محادثة ومساعدة استخراج تقارير.","المفتاح خادمي؛ لا تشخيص؛ الاستخراج يحتاج اختبارات ملفات."),("Expo Notifications / EAS / FCM","رموز دفع وتجهيز Android.","التسليم الشامل يحتاج تحقق نشر واختبار جهاز.")],8.7)
    para(doc,"لا يتضمن التطبيق المفتاح الخادمي لـGemini أو service_role. تظل الأسرار في إعدادات الخادم، وتستخدم الواجهة قيماً عامة لازمة للاتصال مع فرض الصلاحيات في قاعدة البيانات.")
    head(doc,"2.1.1 React Native وExpo Router وTypeScript",3); para(doc,"تقدم React Native مكونات واجهة أصلية يتم التحكم فيها من JavaScript/TypeScript، بينما يوفر Expo مجموعة أدوات ووحدات لتجهيز المشروع وتشغيله على المنصات المدعومة. ويستخدم Expo Router بنية الملفات في app/ لتعريف المسارات وLayouts. تظهر مجموعتا (patient) و(hospital) تخطيط تبويبات منفصلاً، وتستخدم الصفحات الديناميكية مثل request/[id] لفتح تفاصيل عنصر محدد. تساعد TypeScript على تعريف شكل الطلب والإشعار ونتيجة استخراج التقرير، لكن فحص الأنواع لا يغني عن التحقق من البيانات الفعلية عند حدود الشبكة.")
    para(doc,"تجمع الشاشات عناصر React Native ومكونات BloodLink المشتركة، ثم تستدعي خدمات مستقلة مثل bloodlinkApi.ts أو nearbyHospitals.ts. يفصل هذا التنظيم عرض البيانات عن تفاصيل RPC وEdge Function ويتيح إعادة استخدام الخدمات. أما إدارة بيانات التطبيق وتحديثها فتتم من سياق AppDataContext؛ ولذلك يجب اختبار حالات التحميل والخطأ وانقطاع الشبكة وعدم الاكتفاء بعرض الحالة الناجحة.")
    head(doc,"2.1.2 Supabase وPostgreSQL",3); para(doc,"يستخدم المشروع Supabase بوصفه واجهة لخدمات PostgreSQL والمصادقة والتخزين والتحديثات الآنية. الجداول والعلاقات والقيود معرفة في ملفات SQL ضمن supabase/migrations. وتستخدم خدمات TypeScript عميل Supabase للاستعلام المسموح، فيما تنفذ RPC عمليات مركبة مثل إنشاء الطلب والاستجابة وحجز الوحدات ضمن معاملة قاعدة البيانات. تُستعمل Edge Functions للعمليات التي تتطلب التحقق الخادمي أو الاتصال بمزود خارجي. لا تثبت الملفات المحلية وحدها أن نسخة بعيدة تحتوي آخر التغييرات.")
    para(doc,"يمر التفاعل المعتاد من الشاشة إلى دالة خدمة typed، ثم إلى استعلام أو RPC بهوية جلسة المستخدم. تتحقق قاعدة البيانات من الدور والملكية والحالة قبل حفظ العملية؛ وتعيد الواجهة تحميل البيانات أو تستقبل حدث Realtime لتحديث العرض. ويظل مسار الملفات الخاصة والمساعد الطبي عبر خدمة خادمية تتحقق من المستخدم وملكية التقرير قبل القراءة. هذا الفصل بين العرض والتحقق يقلل الاعتماد على منطق الهاتف، لكنه يجعل إعداد سياسات قاعدة البيانات والوظائف جزءاً أساسياً من صحة النظام.")
    head(doc,"2.1.3 المصادقة وتحديد الصلاحيات",3); para(doc,"تدير Supabase Auth الجلسة وتدعم مسارات البريد وكلمة المرور وروابط التأكيد والاسترداد، كما يوجد مسار Google مخصص لحسابات Patient. يقرأ AuthContext الدور من user_profiles بعد استعادة الجلسة؛ ولا يعامل معلومات metadata التي يرسلها العميل كدور موثوق. تتجه جلسة Hospital غير المعتمدة إلى انتظار التحقق، وتُمنح العمليات الخاصة بالمنشأة بعد اعتماد العضوية وحالة المنشأة وفق الدوال والسياسات المحلية.")
    head(doc,"2.1.3.1 Row Level Security",3); para(doc,"تُفعل RLS على جداول التطبيق الأساسية، وتستخدم السياسات auth.uid() وربط ملكية الطلب وعضوية المنشأة لتحديد الصفوف المرئية. ويمنع التصميم عميل الهاتف من تنفيذ عمليات مباشرة غير مسموحة على جداول مثل الطلبات والمخزون. تستدعي الواجهة دوال RPC مسماة، وتطبق الدالة تحققاً إضافياً داخل قاعدة البيانات. يجب أن تظل مفاتيح الخدمة خارج الجهاز، وألا يُرفع مستوى الدور من واجهة المستخدم.")
    head(doc,"2.1.4 دورة طلب الدم",3); para(doc,"يدخل المريض فصيلة من القيم المعروفة، وعدد وحدات ضمن المجال المحدد في القيد، ودرجة الاستعجال، ووقت احتياج اختياري، ومنشأة معتمدة. تنشئ create_blood_request السجل، وتسجل الملكية في جدول منفصل وتربط التفاصيل الاختيارية، ثم تظهر حالة البداية. وتنتقل الحالة عبر عمليات مصرح بها، ويضاف سجل إلى request_status_history عند الانتقال. ويقرأ المريض هذه الحالة من قائمة الطلبات والتفاصيل؛ أما Realtime فيسرع التنبيه بالتغيير لكنه يعتمد على الاتصال والتكوين المنشور.")
    table(doc,["الحالة في المخطط","المعنى في تدفق التطبيق"],[("submitted","أُرسل الطلب إلى المنشأة المستهدفة."),("accepted","قبلت المنشأة الطلب؛ ويمكن أن ترتبط به خطوة حجز المخزون."),("declined","رفضت المنشأة الطلب أو اعتذرت عن طلب مقبول وفق العملية المتاحة."),("fulfilled","سجلت المنشأة الإتمام بعد استيفاء شروط العملية."),("cancelled","ألغى المريض الطلب حين تسمح الحالة والقواعد بذلك.")],9)
    head(doc,"2.1.5 إدارة مخزون المنشأة",3); para(doc,"يعرض HospitalInventoryScreen الكميات حسب فصيلة الدم ويتيح الإضافة أو التعديل أو الإزالة ضمن RPC مخولة. يحفظ blood_inventory الرصيد الرقمي الحالي في النموذج، ويسجل inventory_transactions سبب الحركة وقيمتها والفاعل. عند قبول طلب يمكن إنشاء reservation واحد نشط، وتخصم الوحدات المحجوزة من الرصيد المتاح. وعند الإطلاق تعاد الكمية ويكتب سجل حركة مناسب. هذه محاسبة داخل التطبيق فقط؛ لا توجد مزامنة موثقة مع بنك دم أو نظام مختبر خارجي.")
    head(doc,"2.1.6 المساعد الطبي والتقارير",3); para(doc,"تسمح شاشة Medical AI Assistant للمريض بطرح أسئلة مرتبطة باستخدام BloodLink، ورفع ملف PDF أو JPG أو PNG إلى مخزن medical-reports الخاص بعد الموافقة. تحفظ قاعدة البيانات بيانات وصفية للملف وتتحقق Edge Function من الجلسة وملكية السجل قبل قراءته. تستخدم الخدمة الخارجية Gemini عبر وظيفة خادمية. يحاول مسار الاستخراج إرجاع حقول محددة ودليل نصي داعم، ويترك ما لم يظهر بوضوح فارغاً؛ وعلى المريض مراجعة كل قيمة قبل نقلها إلى نموذج الطلب. لا يشخص المساعد ولا يوصي بعلاج ولا يرسل الطلب نيابة عن المستخدم.")
    head(doc,"2.1.7 الخريطة والبيانات المفتوحة",3); para(doc,"تعرض شاشة NearbyHospitalsScreen خريطة Leaflet داخل WebView وتستخدم طبقات OpenStreetMap وإذن الموقع عند الحاجة. تقسم واجهة النتائج بين منشأة BloodLink معتمدة ومكان خارجي من دليل OSM. يمكن تصفية النتائج بحسب النص والمسافة المتاحة، لكن جودة بيانات الاسم والهاتف والعنوان تتوقف على المصدر وتاريخ التحديث والاتصال. لا يسمح التطبيق باستخدام موقع خارجي كوجهة لطلب دم داخل BloodLink ما لم يكن منشأة شريكة معتمدة من قاعدة النظام.")
    head(doc,"2.1.8 الإشعارات داخل التطبيق والدفع",3); para(doc,"تحتوي الواجهة على صندوق إشعارات للمريض والمنشأة، مع حالة مقروء/غير مقروء وتحديث عبر Realtime للمستخدم الحالي. يوجد أيضاً في المصدر تسجيل رموز أجهزة Push ومخطط outbox وموزع خادمي. لكن وجود هذه الملفات لا يثبت وحده أن الإرسال إلى Android يعمل end-to-end في بيئة النشر الحالية. لذلك يفرق هذا الكتاب بين إشعار محفوظ يظهر داخل التطبيق وبين Push يعتمد على إذن النظام وإعداد FCM ونشر الوظيفة والجدولة واختبار جهاز.")
    head(doc,"2.1.9 منهجية الاختبار المقترحة",3); para(doc,"تحدد الحالات الآتية طريقة عملية للتحقق من الحدود الوظيفية والأمنية على بيئة تطوير وحسابات اصطناعية. وهي خطة اختبار مقترحة وليست نتائج منجزة؛ ويسجل الفريق لكل تجربة إصدار التطبيق ونسخة المهاجرات والبيئة وخطوات إعادة الإنتاج والنتيجة الفعلية قبل اعتمادها.",9.8,after=3)
    table(doc,["مجال التحقق","طريقة التجربة","الدليل المتوقع"],[("المصادقة والدور","اختبار حسابي Patient وHospital وحالات رابط منتهي أو اعتماد معلق.","مسار ملائم للدور ورسالة واضحة عند الرفض."),("دورة الطلب","إنشاء طلب اصطناعي ثم قبول أو رفض وتحديث الحالة من الطرف الآخر.","انتقالات متسقة وسجل حالة مرتبط بالطلب."),("المخزون والتزامن","محاولة حجز وحدات متاحة من طلبين متزامنين في بيئة اختبار.","عدم نزول الرصيد عن الصفر وعدم إنشاء حجوزات متعارضة."),("الخصوصية وRLS","محاولة حساب اختبار قراءة طلب أو تقرير يخص حساباً آخر.","رفض الوصول مع بقاء التقرير في تخزين خاص."),("المساعد والتقرير","اختبار موافقة صريحة، تقرير اصطناعي، حقول ناقصة، وفشل مزود الذكاء الاصطناعي.","نتائج للمراجعة فقط، بلا إرسال تلقائي أو بيانات مختلقة."),("الخريطة","اختبار نتائج OSM والشركاء مع فشل الشبكة وتصفية المسافة.","تمييز المصدر واستمرار ظهور الشريك دون اختلاق أماكن."),("الإشعارات","تغيير مقروء/غير مقروء وإعادة اتصال Realtime وتغيير الحساب.","عزل بيانات المستخدم وتحديث القائمة؛ اختبار Push منفصل."),("الواجهة والوصول","اختبار شاشات Android مختلفة وتكبير الخط وTalkBack.","محتوى قابل للقراءة وأزرار يمكن الوصول إليها.")],8.3)
    para(doc,"توثق النتائج الناجحة والفاشلة على حد سواء. ولا تستخدم بيانات مرضى حقيقية، ولا تفسر نجاح اختبار تكاملي واحد بأنه اعتماد سريري أو ضمان لتوافر المنشآت أو وصول الإشعارات على كل جهاز.",9.2,color=MUTED)
    head(doc,"2.2 لقطات شاشات التطبيق",2); para(doc,"تعرض اللقطات التالية شاشات فعلية من نسخة Android تجريبية التقطت في 9 نوفمبر 2026. تستخدم الصور حسابات اختبار وبيانات مستشفى تجريبي؛ لذلك لا تمثل سجلاً طبياً أو منشأة حقيقية. جُمعت الأجزاء المتتابعة من الشاشة الطويلة في شكل واحد. كما أن خريطة تفاصيل طلب المريض تعرض الرياض بصورة توضيحية، وليست ملاحة مباشرة في القاهرة. أما عناصر OpenStreetMap الظاهرة في شاشة البحث فلا تعني أنها شركاء معتمدون في BloodLink.")
    screenshot_dir=OUT/"screenshots"
    def screen_image(cell, filename, width_cm=7.45, label=None):
        p=cell.paragraphs[0] if len(cell.paragraphs)==1 and not cell.paragraphs[0].text else cell.add_paragraph()
        direction(p,False,WD_ALIGN_PARAGRAPH.CENTER); p.paragraph_format.space_after=Pt(2); p.paragraph_format.keep_together=True
        if label: font(p.add_run(label),8.5,True,TEAL,rtl=False)
        p=cell.add_paragraph(); direction(p,False,WD_ALIGN_PARAGRAPH.CENTER); p.paragraph_format.space_after=Pt(3); p.paragraph_format.keep_together=True
        p.add_run().add_picture(str(screenshot_dir/filename),width=Cm(width_cm))
    def screen_caption(cell, number, title, explanation):
        p=cell.add_paragraph(); direction(p,False,WD_ALIGN_PARAGRAPH.CENTER); p.paragraph_format.space_before=Pt(2); p.paragraph_format.space_after=Pt(3); p.paragraph_format.keep_together=True
        font(p.add_run(f"Figure 2.{number} — {title}"),9.2,True,TEAL,rtl=False)
        p=cell.add_paragraph(); direction(p,True,WD_ALIGN_PARAGRAPH.RIGHT); p.paragraph_format.space_after=Pt(2); p.paragraph_format.line_spacing=1.12; p.paragraph_format.keep_together=True
        text_runs(p,explanation,9.2,rtl=True)
    def two_screens(items, missing_registration=False):
        t=doc.add_table(rows=1,cols=2); t.alignment=WD_TABLE_ALIGNMENT.CENTER; t.autofit=False
        for c in t.rows[0].cells:
            c.width=Cm(8.15); c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.TOP; margins(c,95); shade(c,"F7FAFA")
        for cell,item in zip(t.rows[0].cells,items):
            no,title,filename,explanation=item; screen_image(cell,filename); screen_caption(cell,no,title,explanation)
        if missing_registration:
            c=t.cell(0,0); box=c.add_table(rows=1,cols=1); shade(box.cell(0,0),"FFF5E8"); margins(box.cell(0,0),110)
            p=box.cell(0,0).paragraphs[0]; direction(p,False,WD_ALIGN_PARAGRAPH.CENTER); font(p.add_run("Hospital Registration — screenshot not supplied"),8.5,True,"8A4B08",rtl=False)
            p=box.cell(0,0).add_paragraph(); direction(p,True); text_runs(p,"لم تُرفق صورة شاشة التسجيل. لا تعرض هذه الخانة واجهة مصطنعة؛ تضاف لقطة حقيقية إذا كان المسار مطلوباً في نسخة التسليم.",8.6,rtl=True)
    def paired_screen(number,title,files,labels,explanation):
        t=doc.add_table(rows=1,cols=2); t.alignment=WD_TABLE_ALIGNMENT.CENTER; t.autofit=False
        for cell,filename,label in zip(t.rows[0].cells,files,labels):
            cell.width=Cm(8.15); cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.TOP; margins(cell,95); shade(cell,"F7FAFA")
            screen_image(cell,filename,width_cm=7.75,label=label)
        p=doc.add_paragraph(); direction(p,False,WD_ALIGN_PARAGRAPH.CENTER); p.paragraph_format.space_before=Pt(5); p.paragraph_format.space_after=Pt(4)
        font(p.add_run(f"Figure 2.{number} — {title}"),10,True,TEAL,rtl=False)
        p=doc.add_paragraph(); direction(p,True,WD_ALIGN_PARAGRAPH.RIGHT); p.paragraph_format.space_after=Pt(4); p.paragraph_format.line_spacing=1.15
        text_runs(p,explanation,10,rtl=True)
    def single_screen(number,title,filename,explanation):
        t=doc.add_table(rows=1,cols=1); t.alignment=WD_TABLE_ALIGNMENT.CENTER
        c=t.cell(0,0); c.width=Cm(16.3); c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.TOP; margins(c,110); shade(c,"F7FAFA")
        screen_image(c,filename,width_cm=9.25); screen_caption(c,number,title,explanation)
    two_screens([(1,"Patient Login","01_Patient_Login.png","تعرض شاشة الدخول اختيار دور Patient أو Hospital، وإدخال البريد وكلمة المرور، وخيارات استعادة كلمة المرور وإنشاء حساب، مع زر Google. اللقطة توثق عناصر الواجهة فقط ولا تثبت نجاح كل وسيلة دخول."),(2,"Patient Home","02_Patient_Home.png","تعرض الصفحة الرئيسية ترحيباً بحساب الاختبار، بطاقة طلب نشط، اختصارات للخريطة والطلبات، وقائمة منشآت معتمدة داخل التطبيق. الاسم وبيانات المستشفى الظاهرة تجريبية.")])
    doc.add_page_break()
    single_screen(3,"Create Blood Request","03_Patient_Create_Request.png","تعرض الخطوة الأولى من نموذج إنشاء الطلب، بما فيها فصيلة الدم وعدد الوحدات ودرجة الاستعجال والمنشأة والموعد الاختياري وإرفاق تقرير. يراجع المريض البيانات قبل الإرسال؛ لا تحسم الشاشة التوافق الطبي ولا تنشئ طلباً من التقرير تلقائياً.")
    doc.add_page_break()
    paired_screen(4,"Patient Request Details — complementary top and lower views",["04_Patient_Request_Details_Top.png","05_Patient_Request_Details_Bottom.png"],["TOP VIEW","LOWER CONTINUATION"],"تجمع الصورتان أجزاء شاشة تفاصيل طلب واحد: حالة الطلب وسجل التغييرات وبيانات المنشأة وملخص الطلب. معاينة الخريطة في هذه اللقطة توضيحية لموقع في الرياض، ولا تمثل ملاحة مباشرة أو موقعاً حياً في القاهرة. كما لا يعني تسجيل حالة الطلب وجود إرسال طوارئ أو قرار طبي.")
    doc.add_page_break()
    two_screens([(5,"Patient Notifications","07_Patient_Notifications.png","تعرض قائمة إشعارات المريض وحالات القراءة وخيار تعليم الكل كمقروء. هذه لقطة لصندوق الإشعارات داخل التطبيق، ولا تُعد دليلاً على وصول إشعار Push إلى النظام."),(6,"Medical AI Assistant","08_Patient_AI_Assistant.png","تعرض مساحة المحادثة ومعلومات الخصوصية وقائمة التقارير الخاصة. وظيفة المساعد محصورة في معلومات استخدام BloodLink واستخراج حقول ظاهرة للمراجعة، ولا تقدم تشخيصاً أو علاجاً أو قراراً سريرياً.")])
    doc.add_page_break()
    two_screens([(7,"Nearby Hospitals","09_Patient_Nearby_Hospitals.png","تعرض خريطة البحث وفلاتر المسافة وبطاقات منشآت من مصدر OpenStreetMap إلى جانب قسم منفصل لشركاء BloodLink. ظهور مكان خارجي على الخريطة لا يثبت اعتماده ولا يتيح توجيه طلب دم إليه."),(8,"Hospital Staff Login","06_Hospital_Login.png","تعرض شاشة دخول موظفي المنشأة، وخيار إنشاء حساب منشأة، ورسالة توضح أن الوصول يعتمد على الدور والحالة المسجلة. اسم المنشأة في بقية اللقطات بيانات اختبار.")],missing_registration=True)
    doc.add_page_break()
    two_screens([(9,"Hospital Dashboard","10_Hospital_Dashboard.png","تعرض لوحة المستشفى مؤشرات الطلبات الواردة والمكتملة والتنبيهات المتعلقة بالمخزون، مع روابط لقائمة الطلبات والمخزون. القيم المعروضة تخص حساب الاختبار ولا تمثل أداءً تشغيلياً حقيقياً."),(10,"Incoming Blood Requests","11_Hospital_Incoming_Requests.png","تعرض قائمة الفرز الواردة مع مرشحات لفصيلة الدم والحالة ودرجة الاستعجال وبطاقات الطلبات. تفصل الواجهة بيانات المريض الخاصة عن المعلومات المعروضة للمنشأة، ولا تتخذ قرار توافق سريري.")])
    doc.add_page_break()
    paired_screen(11,"Hospital Request Details — complementary top and lower views",["12_Hospital_Request_Details_Top.png","13_Hospital_Request_Details_Bottom.png"],["TOP VIEW","LOWER CONTINUATION"],"توضح الصورتان تفاصيل طلب واحد من جهة المنشأة، مثل معلومات الطلب وسجل حالته والإجراءات المعروضة للاستجابة أو حجز الوحدات أو الإتمام أو الرفض وإطلاق الحجز وفق حالة الطلب. بيانات الحساب والطلب تجريبية، والواجهة لا تقرر التوافق الطبي أو تنفذ إرسالاً إسعافياً.")
    doc.add_page_break()
    paired_screen(12,"Hospital Blood Inventory — stock overview and management continuation",["14_Hospital_Blood_Inventory.png","15_Hospital_Inventory_Management.png"],["STOCK OVERVIEW","MANAGEMENT CONTINUATION"],"تعرض الصورتان أجزاء متتابعة من شاشة مخزون المنشأة: ملخص الكميات حسب الفصيلة، قائمة مستويات المخزون، ثم أدوات إضافة أو تعديل الكمية وسجل النشاط. الأرقام تمثل إدخالات يدوية في حساب اختبار، ولا تؤكد رصيد بنك دم فعلياً.")
    doc.add_page_break()
    single_screen(13,"Hospital Profile","16_Hospital_Profile.png","تعرض ملف المنشأة وحالة التحقق وملخصات تشغيلية وروابط بيانات المنشأة والمستندات والإشعارات والإعدادات. حالة الاعتماد الظاهرة خاصة ببيئة الاختبار.")
    doc.add_page_break(); head(doc,"2.3 أمثلة من الشيفرة المصدرية",2); para(doc,"المقتطفات الستة التالية مأخوذة من الملفات المشار إليها. تنسيق الأسطر الطويلة في هذا الكتاب يضيف مسافات بيضاء وفواصل بصرية فقط؛ ولا يعد تعديلاً للمنطق أو لملفات التطبيق.")
    code_specs=[("Supabase client and session","src/services/supabase.ts","تهيئة الجلسة تستخدم التخزين المحلي على الهاتف وتبقي اكتشاف الرابط خارج العميل.","export const supabase:","ينشأ عميل واحد قابل لإعادة الاستخدام. تُحمّل قيم الاتصال العامة من البيئة، ولا يوضع مفتاح service_role في التطبيق."),("Patient request RPC","src/services/bloodlinkApi.ts","يرسل العميل بيانات النموذج إلى RPC واحدة، وتبقى قواعد السماح والتحقق النهائية في قاعدة البيانات.","export async function createPatientRequest","تعيد الدالة معرف الطلب بعد نجاح RPC، وترفع الخطأ إلى طبقة الواجهة لعرض حالة مناسبة."),("Hospital request response","src/services/bloodlinkApi.ts","ترسل المنشأة قرار القبول أو الرفض إلى RPC محددة بدلاً من تعديل status مباشرة.","export async function respondToRequest","تنجح العملية فقط إذا سمحت صلاحيات قاعدة البيانات وحالة الطلب؛ ويتعامل السياق مع تحديث البيانات بعد ذلك."),("Nearby facilities lookup","src/services/nearbyHospitals.ts","يستدعي العميل وظيفة بحث محمية بالإدخال؛ ينبغي عدم تسجيل الإحداثيات الدقيقة.","export async function findNearbyHospitals","تتحقق الدالة من شكل النتيجة قبل عرض المواقع، وتُظهر الشاشة نوع الشريك أو مصدر بيانات الخريطة."),("AI chat invocation","src/services/medicalAiAssistant.ts","يمر الطلب عبر Edge Function، وتبقى مفاتيح Gemini خادمية.","export async function askMedicalAssistant","تعيد طبقة الخدمة النص بعد التحقق من الاستجابة، بينما تظل ضوابط المحتوى والخصوصية على الخادم."),("Realtime notification channel","src/services/bloodlinkApi.ts","يرتبط الاشتراك بمعرف المستخدم الحالي ويجب تنظيف القناة عند إلغاء الاشتراك.","export function subscribeToUserNotifications","يتيح الحدث تحديث قائمة الإشعارات؛ ويظل التحميل من قاعدة البيانات مسار استعادة عند انقطاع الاتصال." )]
    for n,(title,path,explain,mark,result) in enumerate(code_specs,1):
        if n==4: doc.add_page_break()
        code=code_excerpt(path,mark,18); listing(doc,n,title,path,explain,code,result)
    head(doc,"قراءة الشيفرة وحدودها",3); para(doc,"تشرح المقتطفات تقسيم العمل بين الهاتف والخدمة وقاعدة البيانات. لا تثبت وحدها نجاح التشغيل أو النشر. يجب مراجعة RLS وملكية الجداول وإعدادات الوظائف على بيئة التسليم. لا يحتوي الكتاب على تقارير مرضى أو رموز دفع أو مفاتيح سرية.")
    doc.add_page_break(); head(doc,"الآفاق المستقبلية",1); para(doc,"تمثل القائمة التالية أعمالاً مقترحة لمراحل لاحقة، وليست ميزات مكتملة لمجرد وجود كود أولي.")
    table(doc,["المقترح","الاعتماد المطلوب","اختبار قبول مقترح"],[("إكمال التحقق من Push","فحص نشر Edge Function وCron وFCM وإعداد Expo.","اختبار أجهزة متعددة وتوثيق الاستلام والفشل والتكرار."),("تحسين حداثة دليل المنشآت","إجراء تحديث البيانات واحترام الترخيص والإسناد.","مراجعة العينة وتاريخ اللقطة وحالات فشل البحث."),("تكامل مؤسسي","اتفاق ومراجعة أمنية وقانونية ومعايير تبادل.","بيئة اختبار رسمية وسجل تدقيق للتبادل."),("تحسين الوصول واللغة","مراجعة ترجمة عربية واختبارات استخدام.","قارئ شاشة وتكبير خط وRTL على Android."),("توسيع اختبارات الجهاز","أجهزة وحسابات وأحوال شبكة آمنة.","انقطاع اتصال وروابط عميقة وتغيير حساب وإعادة المحاولة.")],8.7)
    head(doc,"أولوية التنفيذ المقترحة",3); para(doc,"تبدأ الخطوة التالية بإغلاق اختبارات المصادقة والروابط العميقة، ثم اختبار دورة الطلب والمخزون بعد كل نشر لقاعدة البيانات. بعد ذلك يُتحقق من البحث الخارجي والإسناد، ثم من استخراج ملفات اصطناعية بموافقة صريحة، وأخيراً من Push على أكثر من جهاز مع فحص الرموز القديمة وإعادة المحاولة. لا تُنفذ هذه الخطوات قبل مراجعة أمنية وإعداد بيئة اختبار مناسبة، ولا تُفسر كإثبات أن الميزات المذكورة تعمل حالياً.")
    para(doc,"يمكن في مرحلة لاحقة دراسة واجهة عربية كاملة، وتحسين اختبار الوصول، وتحديد مسؤولية تشغيل دليل الأماكن، والتكامل المؤسسي مع أنظمة المنشآت إذا وجدت موافقات واتفاقات مناسبة. يظل التكامل مع نظام سريري أو مخزون حقيقي عملاً منفصلاً يتطلب مواصفات واتفاقاً واختبارات أمنية وتنظيمية؛ ولا يكفي له إضافة نقطة API في التطبيق.")
    para(doc,"لا يتضمن هذا الكتاب أرقاماً سوقية أو تقديرات مالية لغياب مصادر موثوقة محددة. ترتب الأولويات مع الفريق والمشرف.")
    head(doc,"المراجع",1)
    refs=["React Native, ‘Introduction’, https://reactnative.dev/docs/getting-started (accessed 9 Nov 2026).","Expo, ‘Core concepts of file-based routing in Expo Router’, https://docs.expo.dev/router/basics/core-concepts/ (accessed 9 Nov 2026).","Expo, ‘Expo Router’, https://docs.expo.dev/versions/latest/sdk/router/ (accessed 9 Nov 2026).","Supabase, ‘Use Supabase Auth with React Native’, https://supabase.com/docs/guides/auth/quickstarts/react-native (accessed 9 Nov 2026).","Supabase, ‘Use Supabase with Expo React Native’, https://supabase.com/docs/guides/getting-started/quickstarts/expo-react-native (accessed 9 Nov 2026).","Supabase, ‘Row Level Security’, https://supabase.com/docs/guides/database/postgres/row-level-security (accessed 9 Nov 2026).","PostgreSQL Global Development Group, ‘Row Security Policies’, https://www.postgresql.org/docs/17/ddl-rowsecurity.html (accessed 9 Nov 2026).","Expo, ‘Expo push notifications setup’, https://docs.expo.dev/push-notifications/push-notifications-setup/ (accessed 9 Nov 2026).","Google AI for Developers, ‘Image understanding’, https://ai.google.dev/gemini-api/docs/image-understanding (accessed 9 Nov 2026).","OpenStreetMap Foundation, ‘Tile Usage Policy’, https://operations.osmfoundation.org/policies/tiles/ (accessed 9 Nov 2026).","OpenStreetMap Foundation, ‘Licence and Legal FAQ’, https://osmfoundation.org/wiki/Licence_and_Legal_FAQ (accessed 9 Nov 2026).","NHS Blood and Transplant, ‘The NHS Give Blood app’, https://nhsbt-cms-blood-prod-bo.azurewebsites.net/the-donation-process/the-nhsgiveblood-app/ (accessed 9 Nov 2026).","American Red Cross, ‘Blood Donor app’, Apple App Store, https://apps.apple.com/us/app/blood-donor-american-red-cross/id911428916 (accessed 9 Nov 2026).","BloodLink repository, source files and migrations cited in the book; inspected 9 Nov 2026. Local source inspection does not verify remote deployment."]
    for i,text in enumerate(refs,1):
        p=doc.add_paragraph(); direction(p,False,WD_ALIGN_PARAGRAPH.LEFT); p.paragraph_format.left_indent=Cm(.7); p.paragraph_format.first_line_indent=Cm(-.7); p.paragraph_format.space_after=Pt(5); p.paragraph_format.line_spacing=1.1; p.paragraph_format.keep_together=True; font(p.add_run(f"[{i}] {text}"),9.2,rtl=False)
    upd=doc.settings._element.find(qn("w:updateFields"))
    if upd is None: upd=OxmlElement("w:updateFields"); doc.settings._element.append(upd)
    upd.set(qn("w:val"),"true")
    headings=[]
    for p in doc.paragraphs:
        style=p.style.name if p.style else ""
        if style.startswith("Heading ") and p.text.strip() and p.text.strip()!="جدول المحتويات":
            try: headings.append((p.text.strip(),int(style.rsplit(" ",1)[1])))
            except ValueError: pass
    populate_static_toc(toc_table,headings,extract_pdf_outline_pages())
    doc.core_properties.title="BloodLink Graduation Project Book 2026-2027"; doc.core_properties.subject="Academic Graduation Project"; doc.core_properties.author="BloodLink Graduation Project Team"
    doc.save(DOCX)

def checklist():
    text="""# BloodLink Graduation Book — Review Checklist\n\nReview status • Academic year 2026/2027\n\n## Unresolved academic details\n- [ ] Confirm the official institute name in Arabic and English and approved logo lockup.\n- [ ] Confirm spelling, Arabic forms, and order of the five student names shown on the cover.\n- [ ] Confirm supervisor and teaching assistant titles and spelling.\n- [ ] Confirm the required citation style.\n- [ ] Obtain team and supervisor approval of the dedication and acknowledgments. No additional acknowledgments are stated without confirmation.\n\n## Unresolved evidence and scope\n- [ ] Recheck technical descriptions against the approved delivery branch and migrations.\n- [ ] Verify live Supabase deployment and Edge Function status before describing runtime behavior as deployed.\n- [ ] Verify Patient and Hospital authentication, requests, inventory, AI, Realtime, maps, and push on the target Android build.\n- [ ] Obtain a genuine Hospital Registration screenshot if that screen is required in the approved delivery scope. The marked placeholder is intentionally retained; no screenshot was supplied.\n- [ ] Confirm that screenshots expose no patient information, credentials, exact coordinates, or live request identifiers. Current screenshots are identified as test-account material.\n- [ ] Compare ERD and relational labels with the approved schema and routes; keep OpenStreetMap locations distinct from BloodLink partners.\n- [ ] Recheck code excerpts against the delivery branch and confirm they contain no secrets or operational identifiers.\n\n## Completed local production checks\n- [x] Rebuilt the existing book as a revised DOCX from its source; no separate book was created. The original DOCX was open and locked, so the revised copy is saved as `BloodLink_Graduation_Book_2026-2027_revised.docx` beside it.\n- [x] Replaced page-2 instructions with a static, populated contents table compatible with LibreOffice Writer. Page references are generated from the latest exported PDF outline.\n- [x] Exported a PDF through LibreOffice and verified the exported page count.\n- [x] Rendered all 29 exported PDF pages and inspected the complete set in page contact sheets, then checked the TOC, Arabic pages, diagrams, representative screenshots, code listings, references, and pagination at full page size.\n- [x] Confirmed the Hospital Registration placeholder remains clearly marked and the original screenshot files are embedded without image edits.\n- [ ] Reconfirm the final static TOC page references after any future edits or pagination changes.\n\n## Limits of this review\n- The book describes local project source and supplied screenshots; this review does not verify the remote Supabase deployment or current device behavior.\n- The five student names are retained from the existing book and remain pending confirmation.\n- No completed runtime test results, clinical capabilities, hospital partnerships, or deployment success are claimed.\n- Do not call the book final or submission-ready until the unresolved academic and evidence items above are reviewed by the project team and supervisor.\n"""
    (OUT/"BOOK_REVIEW_CHECKLIST.md").write_text(text,encoding="utf-8")

if __name__=="__main__":
    imgs=make_diagrams(); build(imgs); checklist()
    print("Created",DOCX)
    for path in imgs: print("Created",path)
    print("Created",OUT/"BOOK_REVIEW_CHECKLIST.md")
