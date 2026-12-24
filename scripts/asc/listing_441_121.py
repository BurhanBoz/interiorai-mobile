# -*- coding: utf-8 -*-
"""Roomframe 4.4.1 and Sartorio 1.2.1 — store listing versions (24 Dec 2026). NEVER submits.

The app code is the same as 4.4.0 / 1.2.0; a new version is the only way to change the name, the subtitle,
the keyword field and the description. What changes, from the keyword measurement of 24 Dec
(~/Desktop/Roomframe-Sartorio-Client/belgeler/ASO-KELIMELER.md) and the audit of 23 Dec (ASO.md):
  - keyword fields (Roomframe en-US, de-DE, fr-FR; Sartorio en-US/GB/CA, tr)
  - Roomframe en-US subtitle, Sartorio English name
  - the description no longer promises the 3-day trial removed on 22 Dec: the first design / photo is free
No prices, no credit counts, no competitor names. Release: MANUAL.

    <venv>/bin/python listing_441_121.py roomframe --dry-run
    <venv>/bin/python listing_441_121.py roomframe
    BUILD_NUMBER=145 <venv>/bin/python listing_441_121.py roomframe      # attach the build
"""
import os, re, sys
sys.path.insert(0, os.path.expanduser("~/studio/frame-backend/infra/ops/roomframe/asc"))
import asc_client as A

REVIEW_FIELDS = ("contactFirstName", "contactLastName", "contactPhone", "contactEmail",
                 "demoAccountName", "demoAccountPassword", "demoAccountRequired", "notes")
TRIAL = re.compile(r"\btrial\b|3 days|3-day|3 gün|deneme|essai|3 jours|3 Tage|Testphase|prueba|3 días|prova|3 giorni|"
                   r"proef|3 dagen|3日間|お試し|체험|3일|تجربة|3 أيام", re.I)
CREDIT = re.compile(r"\d+\s*(credits?|kredi)", re.I)
PRICE = re.compile(r"[$€₺£]|\d+[.,]\d\d\b")

RF_FAIR = {   # replaces the body of the "FAIR FROM THE START" paragraph (its heading line stays)
 "en-US": "Your first design is free. After that, choose Pro on a weekly or a yearly plan: it adds room videos, Style Transfer, Outdoor Design and watermark-free downloads. The subscription renews automatically unless you cancel at least 24 hours before the period ends. Prefer not to subscribe? Buy a one-time pack that never expires. Cancel whenever you like.",
 "de-DE": "Dein erstes Design ist kostenlos. Danach gibt es Pro im Wochen- oder Jahresabo: mit Raumvideos, Stilübertragung, Außenbereich und Downloads ohne Wasserzeichen. Das Abo verlängert sich automatisch, wenn du nicht mindestens 24 Stunden vor Ende des Zeitraums kündigst. Lieber kein Abo? Kauf ein einmaliges Paket, das nie verfällt. Jederzeit kündbar.",
 "es-ES": "Tu primer diseño es gratis. Después puedes elegir Pro, con plan semanal o anual: añade vídeos de la habitación, Transferencia de Estilo, Diseño Exterior y descargas sin marca de agua. La suscripción se renueva automáticamente salvo que canceles al menos 24 horas antes de que termine el periodo. ¿Prefieres no suscribirte? Compra un pack único que nunca caduca. Cancela cuando quieras.",
 "fr-FR": "Votre premier design est gratuit. Ensuite, choisissez Pro, à la semaine ou à l'année : il ajoute les vidéos de la pièce, le Transfert de style, le Design extérieur et des téléchargements sans filigrane. L'abonnement se renouvelle automatiquement, sauf résiliation au moins 24 heures avant la fin de la période. Vous préférez ne pas vous abonner ? Achetez un pack unique qui n'expire jamais. Résiliez quand vous voulez.",
 "it": "Il tuo primo design è gratis. Poi puoi scegliere Pro, con piano settimanale o annuale: aggiunge i video della stanza, Trasferimento di Stile, Design Esterni e download senza filigrana. L'abbonamento si rinnova automaticamente, a meno che tu non disdica almeno 24 ore prima della fine del periodo. Preferisci non abbonarti? Acquista un pacchetto una tantum che non scade mai. Disdici quando vuoi.",
 "nl-NL": "Je eerste ontwerp is gratis. Daarna kies je Pro, per week of per jaar: met kamervideo's, Stijloverdracht, Buitenontwerp en downloads zonder watermerk. Het abonnement wordt automatisch verlengd, tenzij je minstens 24 uur voor het einde van de periode opzegt. Liever geen abonnement? Koop een eenmalig pakket dat nooit verloopt. Opzeggen kan altijd.",
 "tr": "İlk tasarımın ücretsiz. Sonrasında haftalık ya da yıllık Pro planını seçebilirsin: oda videoları, Stil Transferi, Dış Mekân Tasarımı ve filigransız indirmeler açılır. Dönem bitmeden en az 24 saat önce iptal etmezsen abonelik kendiliğinden yenilenir. Abone olmak istemezsen süresi hiç dolmayan tek seferlik bir paket alabilirsin. İstediğin an iptal edebilirsin.",
 "ja": "最初のデザインは無料です。その後は、週額または年額のProプランを選べます。Proでは、部屋の動画、スタイル転送、屋外デザイン、透かしなしのダウンロードが使えます。期間終了の24時間前までに解約しない場合、サブスクリプションは自動的に更新されます。登録したくない場合は、期限のない買い切りパックも選べます。いつでも解約できます。",
 "ko": "첫 디자인은 무료입니다. 그다음에는 주간 또는 연간 Pro 요금제를 선택할 수 있습니다. Pro에서는 공간 영상, 스타일 전환, 야외 디자인, 워터마크 없는 다운로드를 이용할 수 있습니다. 기간 종료 최소 24시간 전에 해지하지 않으면 구독이 자동으로 갱신됩니다. 구독을 원하지 않으면 기한 없는 1회 구매 팩을 살 수 있습니다. 언제든 해지할 수 있습니다.",
 "ar-SA": "تصميمك الأول مجاني. بعد ذلك يمكنك اختيار Pro بخطة أسبوعية أو سنوية: يضيف فيديوهات الغرف ونقل الأسلوب والتصميم الخارجي والتنزيل بلا علامة مائية. يتجدد الاشتراك تلقائيًا ما لم تُلغِه قبل نهاية المدة بـ 24 ساعة على الأقل. لا تريد الاشتراك؟ اشترِ باقة لمرة واحدة لا تنتهي صلاحيتها أبدًا. يمكنك الإلغاء متى شئت.",
}
RF_NEW = {
 "en-US": "Small improvements and fixes.", "de-DE": "Kleine Verbesserungen und Fehlerbehebungen.",
 "es-ES": "Pequeñas mejoras y correcciones.", "fr-FR": "Petites améliorations et corrections.",
 "it": "Piccoli miglioramenti e correzioni.", "nl-NL": "Kleine verbeteringen en oplossingen.",
 "tr": "Küçük iyileştirmeler ve düzeltmeler.", "ja": "細かな改善と修正を行いました。",
 "ko": "소소한 개선과 수정이 있었습니다.", "ar-SA": "تحسينات وإصلاحات صغيرة.",
}


def rf_description(lo, d):
    ps = d.split("\n\n")
    assert len(ps) == 8 and TRIAL.search(ps[5]) and ps[5].count("\n") == 1, lo
    ps[5] = ps[5].split("\n", 1)[0] + "\n" + RF_FAIR[lo]
    return "\n\n".join(ps)


def sa_description(lo, d):
    pairs = [("• Yeni aboneler Sartorio Pro'yu 3 gün ücretsiz deneyebilir.", "• İlk fotoğrafın ücretsiz.")] if lo == "tr" else [
        ("You do not need an account, and new subscribers can try Sartorio Pro free for 3 days.",
         "You do not need an account, and your first photo is free."),
        ("• New subscribers can try Sartorio Pro free for 3 days.", "• Your first photo is free.")]
    for old, new in pairs:
        assert d.count(old) == 1, (lo, old)
        d = d.replace(old, new)
    return d


RF_NOTES_HEAD = """DEMO ACCOUNT

The demo account above is the fastest way to evaluate the app. It is on the
free plan and holds credits for several designs (the credit cost of a design
is printed above the Generate button), and can use every feature except Room
Video, Outdoor Design and Style Transfer, which need a Pro subscription.

A guest session also works: a new guest account can make its first design
for free.

NEW IN 4.4.1

- No change to the app's flows, purchases or subscriptions since 4.4.0.
  This version updates the store listing: the subtitle and keywords, and
  the description, which no longer mentions a free trial.

SUBSCRIPTIONS — PRO, WEEKLY OR YEARLY

The subscription screen offers one plan, Pro, in two billing periods:

  - Pro Weekly  (com.roomframeai.subscription.pro.weekly.v2).
  - Pro Yearly  (com.roomframeai.subscription.pro.yearly.v2).
    Paid once a year; a design allowance is added every 30 days.

Neither has an introductory offer: the 3-day free trial that Pro Weekly had
was removed on 22 December 2026. Instead, a new account can make its first
design for free. Pro Monthly
(com.roomframeai.subscription.pro.monthly.v2) is no longer offered in the
app. All prices on the screen come from StoreKit.
"""
SA_NOTES_OLD_1 = re.compile(r"WHAT CHANGED IN 1\.2\.0:.*?as 1\.1\.0\.\n\n", re.S)
SA_NOTES_NEW_1 = ("WHAT CHANGED IN 1.2.1: nothing in the app's flows or purchases since 1.2.0. This version updates the store "
                  "listing: the English name, the keywords, and the description, which no longer mentions a free trial. "
                  "The 3-day free trial that Sartorio Pro Weekly had was removed on 22 December 2026; instead, a new guest "
                  "account can make its first photo for free. The Studio opens on a catalog of what the app makes (on-model "
                  "photo, scenes, product only, short video, turning video, angles), shown with bundled sample images and "
                  "short muted sample videos.\n\n")
SA_NOTES_OLD_2 = ("and start the free trial of Sartorio Pro Weekly with a sandbox account, or buy the credit pack. The trial "
                  "length, the price after it and the renewal terms are printed under the purchase button")
SA_NOTES_NEW_2 = ("and subscribe to Sartorio Pro with a sandbox account, or buy the credit pack. The price and the renewal "
                  "terms are printed under the purchase button")


def rf_notes(old):
    i = old.index("SUBSCRIPTION SCREEN — HOW TO DISMISS IT")
    return RF_NOTES_HEAD + "\n" + old[i:]


def sa_notes(old):
    new, n = SA_NOTES_OLD_1.subn(SA_NOTES_NEW_1, old)
    assert n == 1 and new.count(SA_NOTES_OLD_2) == 1
    return new.replace(SA_NOTES_OLD_2, SA_NOTES_NEW_2)


SA_KW = "photoshoot,fashion,outfit,try,changer,generator,ghost,mannequin,lookbook,hijab,boutique,photography"
SA_NEW_EN = "Small improvements and fixes."
APPS = {
 "roomframe": dict(app="6768418544", version="4.4.1", prev="4.4.0", whats_new=RF_NEW, description=rf_description, notes=rf_notes,
    keywords={"en-US": "home,house,planner,redesign,remodel,visualizer,living,bedroom,kitchen,bathroom,ideas,garden,makeover",
              "de-DE": "zimmer,wohnung,einrichten,gestalten,wohnzimmer,innenarchitektur,room,planner,interior,design,ki,deko",
              "fr-FR": "maison,plan,chambre,salon,renovation,relooking,amenagement,room,planner,decoration,ia,design,idee"},
    info={"en-US": {"subtitle": "Room Decor & Virtual Staging"}}),
 "sartorio": dict(app="6833606015", version="1.2.1", prev="1.2.0", description=sa_description, notes=sa_notes,
    whats_new={"en-US": SA_NEW_EN, "en-GB": SA_NEW_EN, "en-CA": SA_NEW_EN, "tr": "Küçük iyileştirmeler ve düzeltmeler."},
    keywords={"en-US": SA_KW, "en-GB": SA_KW, "en-CA": SA_KW,
              "tr": "model,deneme,butik,kabin,stüdyo,çekim,mankenli,tesettür,kıyafet,fotoğrafı,sanal,vitrin,moda"},
    info={lo: {"name": "Sartorio: AI Model for Clothes"} for lo in ("en-US", "en-GB", "en-CA")}),
}
log = lambda *a: print(*a, flush=True)


def review_detail(vid):
    try:
        return A.get(f"/appStoreVersions/{vid}/appStoreReviewDetail")["data"]
    except Exception:
        return None


def main(name, dry):
    c = APPS[name]; A.APP_ID = c["app"]; VERSION, PREV = c["version"], c["prev"]; tag = "[DRY] " if dry else ""
    for lo, k in c["keywords"].items():
        assert len(k.encode()) <= 100 and " " not in k and len(set(k.split(","))) == len(k.split(",")), (lo, k)
    for lo, a in c["info"].items():
        assert all(len(v) <= 30 for v in a.values()), lo
    vs = A.versions(); prev_id = vs[PREV]["id"]; prev_locs = A.localizations(prev_id)
    in_flight = [k for k, v in vs.items() if k != VERSION and v["attributes"]["appStoreState"] not in ("READY_FOR_SALE", "REPLACED_WITH_NEW_VERSION")]
    want = {}
    for lo, l in prev_locs.items():
        p = l["attributes"]
        w = want[lo] = {"whatsNew": c["whats_new"][lo], "description": c["description"](lo, p["description"]),
                        "keywords": c["keywords"].get(lo, p["keywords"]), "promotionalText": p.get("promotionalText"),
                        "supportUrl": p.get("supportUrl"), "marketingUrl": p.get("marketingUrl")}
        for fld in ("description", "promotionalText", "whatsNew"):
            t = w[fld] or ""
            assert not CREDIT.search(t) and not PRICE.search(t), (lo, fld)
            assert fld != "description" or not TRIAL.search(t.replace("deneme,", "")), (lo, "trial left")
        assert len(w["description"]) <= 4000
    if VERSION in vs:
        vid = vs[VERSION]["id"]; log(f"1) {VERSION} already there → {vs[VERSION]['attributes']['appStoreState']}")
    elif in_flight:
        log(f"❌ in flight: {in_flight}"); return 1
    elif dry:
        log(f"{tag}1) {VERSION} would be opened (MANUAL)")
        for lo in sorted(want):
            p = prev_locs[lo]["attributes"]
            log(f"   {lo:<6} " + " + ".join(k for k in want[lo] if want[lo][k] != p.get(k)))
        log("--- en-US / tr description diff lines")
        for lo in ("en-US", "tr"):
            o, n = prev_locs[lo]["attributes"]["description"].split("\n"), want[lo]["description"].split("\n")
            for x, y in zip(o, n):
                if x != y: log(f"   - {x}\n   + {y}")
        r = review_detail(prev_id); log("--- notes\n" + c["notes"](r["attributes"]["notes"]))
        return 0
    else:
        vid = A.post("/appStoreVersions", json={"data": {"type": "appStoreVersions",
              "attributes": {"platform": "IOS", "versionString": VERSION, "releaseType": "MANUAL"},
              "relationships": {"app": {"data": {"type": "apps", "id": A.APP_ID}}}}})["data"]["id"]
        log(f"1) ✓ {VERSION} opened → {vid}")
    locs = A.localizations(vid)
    for lo in sorted(locs):
        at = locs[lo]["attributes"]
        attrs = {k: v for k, v in want[lo].items() if v and at.get(k) != v}
        log(f"   {lo:<6} {' + '.join(sorted(attrs)) or 'up to date'}")
        if attrs and not dry:
            A.patch(f"/appStoreVersionLocalizations/{locs[lo]['id']}", json={"data": {
                "type": "appStoreVersionLocalizations", "id": locs[lo]["id"], "attributes": attrs}})
    src, cur = review_detail(prev_id), review_detail(vid)
    attrs = {k: src["attributes"].get(k) for k in REVIEW_FIELDS if src["attributes"].get(k) is not None}
    attrs["notes"] = c["notes"](src["attributes"]["notes"]); assert len(attrs["notes"]) <= 4000
    if cur is None:
        log(f"{tag}2) review details created, notes {len(attrs['notes'])} chars")
        if not dry:
            A.post("/appStoreReviewDetails", json={"data": {"type": "appStoreReviewDetails", "attributes": attrs,
                   "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}}})
    else:
        diff = {k: v for k, v in attrs.items() if cur["attributes"].get(k) != v}
        log(f"{tag}2) review details: {', '.join(sorted(diff)) or 'up to date'}")
        if diff and not dry:
            A.patch(f"/appStoreReviewDetails/{cur['id']}", json={"data": {"type": "appStoreReviewDetails", "id": cur["id"], "attributes": diff}})
    # name / subtitle live on the editable appInfo that appears with the new version
    infos = [i for i in A.get(f"/apps/{A.APP_ID}/appInfos")["data"] if i["attributes"].get("state") != "READY_FOR_DISTRIBUTION"]
    if not infos:
        log("3) ❌ no editable appInfo")
    else:
        for l in A.get(f"/appInfos/{infos[0]['id']}/appInfoLocalizations", params={"limit": 60})["data"]:
            w = c["info"].get(l["attributes"]["locale"])
            d = {k: v for k, v in (w or {}).items() if l["attributes"].get(k) != v}
            if w: log(f"{tag}3) {l['attributes']['locale']} appInfo: {d or 'up to date'}")
            if d and not dry:
                A.patch(f"/appInfoLocalizations/{l['id']}", json={"data": {"type": "appInfoLocalizations", "id": l["id"], "attributes": d}})
    B = os.environ.get("BUILD_NUMBER")
    if B:
        b = A.get("/builds", params={"filter[app]": A.APP_ID, "filter[version]": B, "filter[processingState]": "VALID", "limit": 5})["data"]
        if not b: log(f"4) build {B} not VALID yet")
        elif not dry:
            A.patch(f"/appStoreVersions/{vid}/relationships/build", json={"data": {"type": "builds", "id": b[0]["id"]}}); log(f"4) ✓ build {B} attached")
    log(f"{VERSION}: {A.get(f'/appStoreVersions/{vid}')['data']['attributes']['appStoreState']} — not submitted")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], "--dry-run" in sys.argv))
