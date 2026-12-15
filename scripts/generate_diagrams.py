"""Writes docs/diagrams/architecture.drawio (9 pages). Run: python scripts/generate_diagrams.py
Export: draw.io -x -f png -p <page, from 1> -o docs/diagrams/<n>.png docs/diagrams/architecture.drawio
"""

import pathlib
from xml.sax.saxutils import escape

OUT = pathlib.Path(__file__).resolve().parent.parent / "docs" / "diagrams" / "architecture.drawio"

# One color meaning on every page
OURS = "#1971C2"  # built in this repo
EXT = "#E8590C"  # outside systems and people's tools
DATA = "#2B8A3E"  # data stores, queues, caches
INFRA = "#495057"  # hosting, CI, network
RED = "#C92A2A"  # failure path
GREY = "#868E96"
FILL = {OURS: "#E7F5FF", EXT: "#FFF4E6", DATA: "#EBFBEE", INFRA: "#F1F3F5", RED: "#FFF5F5"}

# AWS architecture icon colors (official categories)
AWS_COMPUTE = "#ED7100"
AWS_DB = "#C925D1"
AWS_STORAGE = "#7AA116"
AWS_NET = "#8C4FFF"
AWS_SEC = "#DD344C"
AWS_MGMT = "#E7157B"
AWS_APP = "#E7157B"


class Page:
    def __init__(self, key, name, w=1500, h=900):
        self.key, self.name, self.w, self.h = key, name, w, h
        self.cells, self.n = [], 1

    def id(self):
        self.n += 1
        return f"{self.key}{self.n}"

    def add(self, style, value="", x=0, y=0, w=120, h=60, parent="1", edge=False, src=None, tgt=None, points=None):
        cid = self.id()
        a = f'id="{cid}" value="{escape(value, {chr(34): "&quot;"})}" style="{style}" parent="{parent}"'
        if edge:
            a += ' edge="1"' + (f' source="{src}"' if src else "") + (f' target="{tgt}"' if tgt else "")
            pts = ""
            if points:
                pts = '<Array as="points">' + "".join(f'<mxPoint x="{px}" y="{py}"/>' for px, py in points) + "</Array>"
            geo = f'<mxGeometry relative="1" as="geometry">{pts}</mxGeometry>'
        else:
            a += ' vertex="1"'
            geo = f'<mxGeometry x="{x}" y="{y}" width="{w}" height="{h}" as="geometry"/>'
        self.cells.append(f"<mxCell {a}>{geo}</mxCell>")
        return cid

    def title(self, text, sub=""):
        self.add("text;html=1;fontSize=20;fontStyle=1;align=left;verticalAlign=middle;", text, 40, 16, 1000, 32)
        if sub:
            self.add("text;html=1;fontSize=12;fontColor=#495057;align=left;verticalAlign=middle;", sub, 40, 46, 1300, 22)

    def box(self, label, x, y, w, h, color, bold=False, size=12):
        return self.add(
            f"rounded=1;arcSize=8;html=1;whiteSpace=wrap;fillColor={FILL.get(color, '#FFFFFF')};strokeColor={color};"
            f"strokeWidth=1.5;fontSize={size};{'fontStyle=1;' if bold else ''}",
            label, x, y, w, h,
        )

    def db(self, label, x, y, w=120, h=74, color=DATA):
        return self.add(
            f"shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=10;html=1;whiteSpace=wrap;fillColor={FILL[color]};"
            f"strokeColor={color};strokeWidth=1.5;fontSize=11;",
            label, x, y, w, h,
        )

    def queue(self, label, x, y, w=150, h=48):
        return self.add(
            f"shape=mxgraph.basic.layered_rect;dx=8;html=1;whiteSpace=wrap;fillColor={FILL[DATA]};strokeColor={DATA};"
            "strokeWidth=1.5;fontSize=11;",
            label, x, y, w, h,
        )

    def redis(self, label, x, y, size=54):
        # Official Redis logo shape from the draw.io "mscae" / "cisco" set is not stable; use the AWS ElastiCache icon.
        return self.aws("elasticache_for_redis", label, x, y, AWS_DB, size)

    def group(self, label, x, y, w, h, color, dashed=True):
        return self.add(
            f"rounded=1;arcSize=3;html=1;fillColor=none;{'dashed=1;' if dashed else ''}strokeColor={color};strokeWidth=2;"
            f"verticalAlign=top;align=left;spacingLeft=10;spacingTop=4;fontStyle=1;fontColor={color};fontSize=12;",
            label, x, y, w, h,
        )

    def aws_group(self, kind, label, x, y, w, h, stroke, dashed=False):
        icons = {"cloud": "group_aws_cloud_alt", "region": "group_region", "vpc": "group_vpc2",
                 "public": "group_security_group", "private": "group_security_group", "az": None}
        icon = icons.get(kind)
        style = (
            f"points=[];outlineConnect=0;html=1;whiteSpace=wrap;fontSize=12;fontStyle=1;container=1;collapsible=0;"
            f"recursiveResize=0;shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.{icon};strokeColor={stroke};fillColor=none;"
            f"verticalAlign=top;align=left;spacingLeft=30;fontColor={stroke};{'dashed=1;' if dashed else 'dashed=0;'}"
            if icon else
            f"rounded=0;html=1;fillColor=none;dashed=1;strokeColor={stroke};verticalAlign=top;align=center;fontColor={stroke};fontSize=12;fontStyle=1;"
        )
        return self.add(style, label, x, y, w, h)

    def aws(self, res, label, x, y, color, size=54):
        return self.add(
            f"sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor={color};strokeColor=#ffffff;dashed=0;"
            f"verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=11;fontStyle=0;aspect=fixed;"
            f"shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.{res};labelBackgroundColor=#FFFFFF;",
            label, x, y, size, size,
        )

    def person(self, label, x, y):
        return self.add(
            "shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;html=1;outlineConnect=0;fontSize=12;"
            "strokeColor=#343A40;fillColor=#FFFFFF;",
            label, x, y, 30, 56,
        )

    def arrow(self, s, t, label="", color=GREY, dashed=False, points=None, both=False):
        return self.add(
            f"edgeStyle=orthogonalEdgeStyle;rounded=1;html=1;endArrow=block;endFill=1;strokeColor={color};strokeWidth=1.5;"
            f"fontSize=10;labelBackgroundColor=#FFFFFF;{'dashed=1;' if dashed else ''}{'startArrow=block;startFill=1;' if both else ''}",
            label, edge=True, src=s, tgt=t, points=points,
        )

    def line(self, s, t, label=""):
        return self.add(f"endArrow=none;html=1;strokeColor={GREY};fontSize=10;labelBackgroundColor=#FFFFFF;", label, edge=True, src=s, tgt=t)

    def text(self, label, x, y, w=300, h=24, size=11, bold=False, color="#212529", align="left"):
        return self.add(
            f"text;html=1;whiteSpace=wrap;align={align};verticalAlign=middle;fontSize={size};fontColor={color};"
            f"{'fontStyle=1;' if bold else ''}",
            label, x, y, w, h,
        )

    def legend(self, x, y):
        self.text("Legend", x, y, 120, 20, 12, True)
        for i, (c, t) in enumerate([(OURS, "Built in this repo"), (EXT, "Outside system / user tool"),
                                    (DATA, "Data store / queue / cache"), (INFRA, "Hosting / CI / network"),
                                    (RED, "Failure path")]):
            self.add(f"rounded=1;html=1;fillColor={FILL[c]};strokeColor={c};strokeWidth=1.5;", "", x, y + 26 + i * 22, 16, 14)
            self.text(t, x + 24, y + 21 + i * 22, 190, 22, 11)

    def table(self, title, fields, x, y, color=DATA, w=240):
        h = 26 + 16 * len(fields)
        cid = self.add(
            f"swimlane;fontStyle=1;startSize=26;fillColor={FILL.get(color, '#fff')};strokeColor={color};html=1;fontSize=12;",
            title, x, y, w, h,
        )
        self.add("text;html=1;align=left;verticalAlign=top;spacingLeft=6;fontSize=10;whiteSpace=wrap;",
                 "<br>".join(fields), 0, 26, w, h - 26, parent=cid)
        return cid

    def az(self, path, label, x, y, size=50):
        return self.add(
            f"image;aspect=fixed;html=1;points=[];align=center;fontSize=11;image=img/lib/azure2/{path}.svg;"
            "verticalLabelPosition=bottom;verticalAlign=top;labelBackgroundColor=#FFFFFF;",
            label, x, y, size, size,
        )

    def phone(self, label, x, y, color=OURS):
        return self.add(
            f"shape=mxgraph.android.phone2;strokeWidth=2;html=1;fillColor={FILL[color]};strokeColor={color};"
            "verticalLabelPosition=bottom;verticalAlign=top;fontSize=11;whiteSpace=wrap;",
            label, x, y, 50, 90,
        )

    def state(self, label, x, y, color=OURS, w=150, h=50):
        return self.add(
            f"rounded=1;arcSize=30;html=1;whiteSpace=wrap;fillColor={FILL[color]};strokeColor={color};fontSize=11;",
            label, x, y, w, h,
        )

    def dot(self, x, y):
        return self.add("ellipse;html=1;fillColor=#212529;strokeColor=none;", "", x, y, 20, 20)

    def xml(self):
        edges = [c for c in self.cells if 'edge="1"' in c]
        others = [c for c in self.cells if 'edge="1"' not in c]
        body = '<mxCell id="0"/><mxCell id="1" parent="0"/>' + "".join(edges + others)
        return (
            f'<diagram id="{self.key}" name="{escape(self.name)}"><mxGraphModel dx="{self.w}" dy="{self.h}" grid="1" gridSize="10" '
            f'guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="{self.w}" '
            f'pageHeight="{self.h}" math="0" shadow="0"><root>{body}</root></mxGraphModel></diagram>'
        )


pages = []


def msg(p, xs, a, b, label, y, color="#212529"):
    p.add(f"endArrow=block;endFill=1;html=1;strokeColor={color};fontSize=10;labelBackgroundColor=#FFFFFF;fontColor={color};", label, edge=True)
    p.cells[-1] = p.cells[-1].replace('<mxGeometry relative="1" as="geometry"></mxGeometry>',
        f'<mxGeometry relative="1" as="geometry"><mxPoint x="{xs[a]}" y="{y}" as="sourcePoint"/><mxPoint x="{xs[b]}" y="{y}" as="targetPoint"/></mxGeometry>')


def lifelines(p, cols, top=90, gap=270, x0=60, height=780):
    xs = []
    for i, (n, c) in enumerate(cols):
        x = x0 + i * gap
        xs.append(x + 90)
        p.box(f"<b>{n}</b>", x, top, 180, 40, c)
        p.add(f"line;strokeWidth=1;direction=south;html=1;dashed=1;strokeColor={GREY};", "", x + 89, top + 40, 2, height)
    return xs


# ---------- 1. Context ----------
p = Page("ctx", "1 System context", 1400, 700)
p.title("System context (C4 level 1)", "Bookings for clinics, salons and agencies on Supabase")
cust = p.person("Customer", 60, 160)
staff = p.person("Staff / owner", 60, 430)
app = p.box("<b>Booking platform</b><br>React app + Supabase<br>(Postgres, Auth, Realtime, Edge Functions)", 330, 270, 300, 100, OURS)
stripe = p.box("<b>Stripe</b><br>Checkout + webhooks", 760, 140, 240, 60, EXT)
fcm = p.box("<b>Firebase Cloud Messaging</b><br>push reminders", 760, 290, 240, 60, EXT)
mail = p.box("<b>Email provider</b><br>(Mailpit locally)", 760, 440, 240, 60, EXT)
gh = p.box("<b>GitHub Actions</b><br>pgTAP, race, functions, Playwright", 330, 90, 300, 60, INFRA)
p.arrow(cust, app, "book, pay, cancel")
p.arrow(staff, app, "live calendar")
p.arrow(app, stripe, "checkout session")
p.arrow(stripe, app, "webhook (signed)", dashed=True, points=[(880, 240), (480, 240)])
p.arrow(app, fcm, "push")
p.arrow(app, mail, "email")
p.arrow(gh, app, "tests", dashed=True)
p.legend(1100, 420)
pages.append(p)

# ---------- 2. Containers ----------
p = Page("cnt", "2 Containers", 1600, 860)
p.title("Containers (C4 level 2)", "Supabase services (local: CLI in Docker; hosted: Supabase project)")
web = p.box("<b>web</b> React 19 + Vite<br>shadcn/ui, supabase-js", 60, 130, 260, 70, OURS)
p.group("Supabase", 380, 90, 820, 720, INFRA)
kong = p.box("API gateway (Kong) :54321", 420, 130, 260, 50, INFRA)
auth = p.box("<b>Auth</b> (GoTrue)<br>email + password, JWT", 420, 230, 220, 60, INFRA)
rest = p.box("<b>PostgREST</b><br>tables, RPC", 680, 230, 200, 60, INFRA)
rt = p.box("<b>Realtime</b><br>postgres_changes (RLS)", 920, 230, 230, 60, INFRA)
edge = p.box("<b>Edge Functions</b> (Deno)<br>create-checkout, stripe-webhook,<br>send-reminders", 420, 360, 300, 80, OURS)
stor = p.box("<b>Storage</b><br>staff-photos bucket", 920, 360, 230, 60, INFRA)
pg = p.db("Postgres 17<br>bookings + exclusion constraint,<br>RLS, pg_cron, pg_net, Vault", 640, 540, 260, 140)
mp = p.box("Mailpit (local email)", 420, 560, 180, 50, INFRA)
sm = p.box("<b>stripe-mock</b> (CI/local)<br>or Stripe API", 1260, 360, 240, 60, EXT)
fcm = p.box("<b>FCM HTTP v1</b>", 1260, 480, 240, 50, EXT)
p.arrow(web, kong, "HTTPS + JWT")
p.arrow(kong, auth, "")
p.arrow(kong, rest, "")
p.arrow(kong, rt, "WebSocket", points=[(1035, 155)])
p.arrow(kong, edge, "", points=[(400, 155), (400, 400)])
p.arrow(rest, pg, "SQL as the user (RLS)")
p.arrow(rt, pg, "WAL", points=[(1175, 260), (1175, 610), (900, 610)])
p.arrow(edge, pg, "service role", points=[(570, 500), (700, 500)])
p.arrow(pg, edge, "pg_net: send-reminders (every 5 min)", dashed=True, points=[(860, 500), (700, 460)])
p.arrow(edge, sm, "", points=[(760, 400), (760, 330), (1380, 330)])
p.arrow(edge, fcm, "", dashed=True, points=[(700, 455), (1230, 455), (1230, 505)])
p.arrow(edge, mp, "email API")
p.legend(1260, 620)
pages.append(p)

# ---------- 3. Deployment ----------
p = Page("dep", "3 Deployment", 1500, 720)
p.title("Deployment: hosted Supabase + static web; CI on local Supabase")
p.group("Production (not applied here)", 40, 90, 680, 420, DATA)
p.box("Supabase project (region near customers)<br>supabase db push · functions deploy", 70, 130, 620, 60, INFRA)
p.box("Edge Function secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET,<br>FCM_SERVICE_ACCOUNT, MAIL_API_URL", 70, 210, 620, 60, EXT)
p.box("Vault: functions_url, service_role_key (pg_cron)", 70, 290, 620, 40, DATA)
p.box("web: static build on any CDN (Cloudflare Pages, Netlify, S3+CloudFront)", 70, 350, 620, 40, OURS)
p.box("Stripe webhook endpoint -> /functions/v1/stripe-webhook", 70, 410, 620, 40, EXT)
p.group("GitHub Actions", 780, 90, 680, 600, INFRA)
steps = ["npm ci; supabase start (CLI, Docker)", "stripe-mock on the Supabase network", "db reset: migrations + seed",
         "pgTAP: 25 checks (rules + RLS)", "Vault secrets; one pg_cron reminder run", "race: 100 concurrent inserts, 1 wins",
         "Edge Function tests (6)", "web build + Playwright (3)"]
prev = None
for i, s_ in enumerate(steps):
    b = p.box(s_, 810, 130 + i * 66, 620, 44, INFRA, bold=i == 5)
    if prev:
        p.arrow(prev, b, "")
    prev = b
pages.append(p)

# ---------- 4. Data flow ----------
p = Page("df", "4 Data flow", 1600, 650)
p.title("Data flow: from a click to a confirmed, reminded appointment")
c = p.box("customer picks a slot<br>(available_slots RPC)", 40, 150, 200, 60, OURS)
ins = p.box("<b>INSERT booking</b><br>trigger: period, price,<br>hours, staff offers service", 300, 140, 230, 80, OURS)
ex = p.box("exclusion constraint<br>23P01 if taken", 300, 300, 230, 50, RED)
hold = p.db("pending_payment<br>hold 15 min", 600, 120, 160, 100)
co = p.box("create-checkout<br>(idempotency key)", 820, 150, 190, 60, OURS)
st = p.box("Stripe Checkout", 1070, 150, 160, 60, EXT)
wh = p.box("stripe-webhook<br>event id once", 1290, 150, 190, 60, OURS)
conf = p.db("confirmed", 1290, 290, 160, 80)
cron = p.box("pg_cron: expire holds (1 min)<br>send reminders (5 min)", 760, 300, 260, 60, INFRA)
rem = p.box("reminders row (booking, kind,<br>channel) -> email / push", 760, 430, 260, 60, OURS)
rt = p.box("Realtime -> staff calendar", 300, 430, 230, 50, OURS)
for a, b, l in [(c, ins, ""), (ins, hold, ""), (hold, co, ""), (co, st, ""), (st, wh, "event"), (wh, conf, "")]:
    p.arrow(a, b, l)
p.arrow(ins, ex, "overlap", color=RED)
p.arrow(hold, cron, "expired -> cancelled", dashed=True, points=[(680, 330)])
p.arrow(conf, rem, "", points=[(1370, 460)])
p.arrow(cron, rem, "")
p.arrow(ins, rt, "change", dashed=True, points=[(250, 300), (250, 455)])
p.legend(80, 520)
pages.append(p)

# ---------- 5. Sequence ----------
p = Page("seq", "5 Sequence", 1650, 940)
p.title("Sequence: book and pay", "Normal path in black, conflict and payment edge cases in red")
xs = lifelines(p, [("Customer app", OURS), ("PostgREST", INFRA), ("Postgres", DATA), ("Edge Functions", OURS), ("Stripe", EXT), ("Staff app", OURS)])
msg(p, xs, 0, 1, "rpc available_slots(service, staff, day)", 160)
msg(p, xs, 0, 1, "POST /bookings (JWT)", 210)
msg(p, xs, 1, 2, "INSERT as user: RLS + trigger + constraint", 250)
msg(p, xs, 2, 5, "Realtime change (RLS)", 290)
msg(p, xs, 0, 3, "create-checkout {booking_id}", 340)
msg(p, xs, 3, 4, "checkout.sessions.create (idempotency key)", 380)
msg(p, xs, 4, 3, "event checkout.session.completed", 430)
msg(p, xs, 3, 2, "insert payment (event id once); confirm booking", 470)
msg(p, xs, 2, 5, "Realtime: confirmed", 510)
p.add(f"rounded=1;arcSize=4;html=1;whiteSpace=wrap;fillColor=none;strokeColor={RED};strokeWidth=1.5;fontSize=12;align=left;verticalAlign=top;spacingLeft=12;spacingTop=6;",
      "<b>alt: edge cases</b>", 40, 550, 1580, 360)
msg(p, xs, 2, 1, "23P01: slot taken by a concurrent request", 600, RED)
msg(p, xs, 1, 0, "HTTP 400 code 23P01 -> 'someone just took that time', reload slots", 640, RED)
msg(p, xs, 4, 3, "same event again (Stripe retry)", 700, RED)
msg(p, xs, 3, 4, "unique event id -> duplicate, nothing changes", 740, RED)
msg(p, xs, 4, 3, "payment after the 15-minute hold expired", 800, RED)
msg(p, xs, 3, 4, "refunds.create (idempotent); payment = refunded_late_payment", 840, RED)
msg(p, xs, 4, 3, "forged signature -> 400", 880, RED)
pages.append(p)

# ---------- 6. Use cases ----------
p = Page("uc", "6 Use cases", 1400, 720)
p.title("Use cases")
cu = p.person("Customer", 80, 220)
st = p.person("Staff", 1250, 200)
ow = p.person("Owner", 1250, 470)
p.group("Booking platform", 260, 90, 900, 590, OURS)
items = [("Find a free time", 290, 120), ("Book and pay", 290, 200), ("Cancel 24 h ahead", 290, 280), ("Get reminders (email, push)", 290, 360),
         ("See my bookings", 290, 440), ("Live week calendar", 740, 140), ("Mark completed / no-show", 740, 220), ("Cancel any time", 740, 300),
         ("Set services, prices, hours", 740, 420), ("Upload staff photos", 740, 500), ("See payments", 740, 580)]
els = [p.add(f"ellipse;html=1;whiteSpace=wrap;fillColor={FILL[OURS]};strokeColor={OURS};fontSize=11;", t, x, y, 380, 56) for t, x, y in items]
for i in range(5):
    p.line(cu, els[i])
for i in range(5, 8):
    p.line(st, els[i])
for i in range(8, 11):
    p.line(ow, els[i])
pages.append(p)

# ---------- 7. Modules ----------
p = Page("mod", "7 Modules", 1500, 760)
p.title("Modules")
m1 = p.table("migrations/0001 booking_core", ["tables, exclusion constraint", "prepare_booking() trigger", "available_slots(), expire_holds()"], 60, 110, DATA, 330)
m2 = p.table("migrations/0002 rls", ["policies (11 tables)", "is_member(), cancel_booking()", "storage policy"], 60, 300, DATA, 330)
m3 = p.table("migrations/0003-0004", ["due_reminders()", "invoke_reminders() (pg_net, Vault)", "pg_cron jobs"], 60, 490, DATA, 330)
f1 = p.table("functions/create-checkout", ["RLS read, idempotency key"], 470, 110, OURS, 300)
f2 = p.table("functions/stripe-webhook", ["signature, event once, refund late"], 470, 250, OURS, 300)
f3 = p.table("functions/send-reminders", ["claim row, email API, fcm.ts"], 470, 390, OURS, 300)
sh = p.table("functions/_shared/clients.ts", ["admin(), asUser(), stripe (mock-aware)"], 470, 530, OURS, 300)
w = p.table("web/src", ["pages: Catalogue, Book, MyBookings,", "StaffCalendar (Realtime), Login", "lib: supabase, auth"], 860, 110, OURS, 330)
t = p.table("tests", ["supabase/tests (pgTAP 25)", "tests/functions.test.mjs (6)", "loadtest/race.mjs", "web/e2e (Playwright 3)"], 860, 330, INFRA, 330)
for a in (f1, f2, f3):
    p.arrow(a, sh, "", dashed=True)
p.arrow(w, f1, "")
pages.append(p)

# ---------- 8. ERD ----------
p = Page("erd", "8 ERD", 1600, 760)
p.title("Database")
biz = p.table("businesses", ["<b>id</b>", "name, slug, kind, timezone"], 60, 110, DATA, 260)
mem = p.table("members", ["<b>business_id, user_id</b>", "role (owner|staff)"], 60, 280, DATA, 260)
stf = p.table("staff", ["<b>id</b>", "<i>business_id</i>, user_id", "display_name, photo_path, active"], 400, 110, DATA, 280)
svc = p.table("services", ["<b>id</b>", "<i>business_id</i>", "duration_min, price_cents, currency"], 400, 300, DATA, 280)
ss = p.table("staff_services", ["<b>staff_id, service_id</b>"], 400, 480, DATA, 280)
wh = p.table("working_hours", ["<b>staff_id, weekday, starts</b>", "ends"], 400, 590, DATA, 280)
bk = p.table("bookings", ["<b>id</b>", "business, service, staff, customer", "starts_at, <b>period tstzrange</b>", "status, price_cents, hold_expires_at",
                          "checkout_session_id (unique)", "EXCLUDE (staff_id =, period &&)"], 760, 110, OURS, 320)
pay = p.table("payments", ["<b>id</b>", "<i>booking_id</i>", "<b>stripe_event_id</b> (unique)", "amount_cents, status"], 1160, 110, OURS, 280)
rem = p.table("reminders", ["<b>booking_id, kind, channel</b>", "sent_at"], 1160, 320, OURS, 280)
dev = p.table("device_tokens", ["<b>token</b>", "user_id, platform"], 1160, 470, DATA, 280)
rel = f"edgeStyle=entityRelationEdgeStyle;html=1;endArrow=ERmandOne;startArrow=ERzeroToMany;strokeColor={GREY};"
for a, b in [(mem, biz), (stf, biz), (svc, biz), (ss, stf), (ss, svc), (wh, stf), (bk, stf), (bk, svc), (pay, bk), (rem, bk)]:
    p.add(rel, edge=True, src=a, tgt=b)
pages.append(p)

# ---------- 9. States ----------
p = Page("st", "9 State machine", 1500, 600)
p.title("State machine: a booking")
s0 = p.dot(40, 245)
pend = p.state("pending_payment<br>(hold 15 min)", 100, 230, EXT, 170)
conf = p.state("confirmed", 400, 120, DATA)
canc = p.state("cancelled", 400, 360, RED)
comp = p.state("completed", 700, 60, DATA)
nosh = p.state("no_show", 700, 200, INFRA)
p.arrow(s0, pend, "paid service")
p.arrow(s0, conf, "free service", points=[(55, 145)])
p.arrow(pend, conf, "webhook: paid", points=[(185, 145)])
p.arrow(pend, canc, "hold expired / cancel", points=[(185, 385)])
p.arrow(conf, canc, "cancel (customer >24 h, staff any time)")
p.arrow(conf, comp, "staff")
p.arrow(conf, nosh, "staff")
p.text("Only pending_payment and confirmed occupy the calendar (exclusion constraint WHERE clause).", 100, 480, 900, 22, 11)
p.legend(1150, 300)
pages.append(p)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text('<mxfile host="generate_diagrams.py">' + "".join(pg.xml() for pg in pages) + "</mxfile>\n", encoding="utf-8")
print(f"wrote {OUT} ({len(pages)} pages)")
