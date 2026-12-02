"""
回測用的長期收盤價（最多 500 個交易日，約 2 年）＋除權息資料：
  bt/dates.json  交易日清單 ["20241202", ...]
  bt/NN.json     {代號: [收盤價, ...]}，跟 dates 一一對應，沒交易是 null（分 40 個檔，跟 hist 一樣）
  bt/ex.json     {代號: [[除權息日, 除權息前收盤價, 參考價], ...]}，用來算「含股利」報酬
每天由 extra.py 呼叫 add_today()；第一次要回補：BT_BACKFILL=500 python bt.py
"""
import json, os, re, sys, time
from datetime import datetime, timedelta, timezone

import update as U

TW = timezone(timedelta(hours=8))
SHARDS = 40
KEEP = 500


def shard(code):
    return sum(ord(ch) for ch in code) % SHARDS


def load(path, default):
    try:
        return json.load(open(path, encoding="utf-8"))
    except Exception:
        return default


def save(path, obj):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    json.dump(obj, open(path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


def load_cols():
    """讀成 {日期: {代號: 收盤}}"""
    dates = load("bt/dates.json", [])
    cols = {d: {} for d in dates}
    for i in range(SHARDS):
        for code, arr in load(f"bt/{i:02d}.json", {}).items():
            for d, c in zip(dates, arr):
                if c is not None:
                    cols[d][code] = c
    return cols


def save_cols(cols):
    dates = sorted(d for d in cols if cols[d])[-KEEP:]
    codes = set()
    for d in dates:
        codes.update(cols[d])
    shards = {i: {} for i in range(SHARDS)}
    for code in codes:
        arr = [cols[d].get(code) for d in dates]
        # 開頭的 null 去掉會讓對齊變複雜，所以保留；但整列都是 null 的不要
        if any(v is not None for v in arr):
            shards[shard(code)][code] = arr
    save("bt/dates.json", dates)
    for i, obj in shards.items():
        save(f"bt/{i:02d}.json", obj)
    print("回測資料：", len(dates), "天，", len(codes), "檔", dates[0] if dates else "", "~", dates[-1] if dates else "")


def put(cols, ymd, rows):
    col = cols.setdefault(ymd, {})
    for s in rows:
        if s[4] is not None:
            col[s[0]] = s[4]


# ---------- 除權息 ----------
def _num(x):
    return U.num(x)


def fetch_ex(start, end):
    """start/end: date。回傳 {代號: [[YYYYMMDD, 前收, 參考價], ...]}"""
    out = {}

    def add(code, ymd, before, ref):
        code = str(code).strip(); b = _num(before); r = _num(ref)
        if not code or not b or not r or b <= 0 or r <= 0 or r > b * 1.5:
            return
        out.setdefault(code, []).append([ymd, b, r])

    cur = start
    while cur <= end:
        nxt = min(end, cur + timedelta(days=89))
        j = U.get(f"https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate={cur:%Y%m%d}&endDate={nxt:%Y%m%d}&response=json")
        if j and j.get("data"):
            f = j.get("fields", [])
            ic, idt, ib, ir = f.index("股票代號"), f.index("資料日期"), f.index("除權息前收盤價"), f.index("除權息參考價")
            for row in j["data"]:
                m = re.match(r"(\d+)年(\d+)月(\d+)日", row[idt])
                if m:
                    add(row[ic], f"{int(m[1])+1911}{int(m[2]):02d}{int(m[3]):02d}", row[ib], row[ir])
        time.sleep(3)
        j = U.get(f"https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?startDate={cur:%Y}%2F{cur:%m}%2F{cur:%d}&endDate={nxt:%Y}%2F{nxt:%m}%2F{nxt:%d}&response=json")
        try:
            t = j["tables"][0]; f = t["fields"]
            ic, idt, ib, ir = f.index("代號"), f.index("除權息日期"), f.index("除權息前收盤價"), f.index("除權息參考價")
            for row in t["data"]:
                m = re.match(r"(\d+)/(\d+)/(\d+)", row[idt])
                if m:
                    add(row[ic], f"{int(m[1])+1911}{int(m[2]):02d}{int(m[3]):02d}", row[ib], row[ir])
        except Exception as e:  # noqa
            print("上櫃除權息讀不到：", cur, e)
        time.sleep(3)
        cur = nxt + timedelta(days=1)
    return out


def merge_ex(new, first_date):
    ex = load("bt/ex.json", {})
    for code, rows in new.items():
        have = {r[0]: r for r in ex.get(code, [])}
        for r in rows:
            have[r[0]] = r
        ex[code] = sorted(have.values())
    # 只留回測範圍內的
    for code in list(ex):
        ex[code] = [r for r in ex[code] if r[0] >= first_date]
        if not ex[code]:
            del ex[code]
    save("bt/ex.json", ex)
    print("除權息：", sum(len(v) for v in ex.values()), "筆")


def add_today(today, stocks):
    cols = load_cols()
    put(cols, today.replace("-", ""), stocks)
    save_cols(cols)
    dates = load("bt/dates.json", [])
    if dates:
        now = datetime.now(TW).date()
        merge_ex(fetch_ex(now - timedelta(days=10), now + timedelta(days=1)), dates[0])


def checkpoint(k):
    """在 GitHub 上跑時，每補一段就先存起來，就算時間到被中斷也不會全部白做。"""
    if not os.environ.get("GITHUB_ACTIONS"):
        return
    import subprocess as sp
    sp.run("git add bt && git commit -q -m '回補回測資料（進度 %d 天）' && "
           "for i in 1 2 3 4 5; do git pull -q --rebase origin main && git push -q && break; sleep 15; done" % k,
           shell=True)


def backfill(n):
    cols = load_cols()
    have = sorted(d for d in cols if cols[d])
    day = datetime.strptime(have[0], "%Y%m%d") if have else datetime.now(TW).replace(tzinfo=None) + timedelta(days=1)  # 沒資料時從今天開始（收盤後有資料）
    misses = 0
    while len([d for d in cols if cols[d]]) < n and misses < 30:
        day -= timedelta(days=1)
        if day.weekday() >= 5:
            continue
        ymd = day.strftime("%Y%m%d")
        mi = U.get(f"{U.BASE}/afterTrading/MI_INDEX?date={ymd}&type=ALLBUT0999&response=json")
        listed, _ = U.parse_listed(mi)
        time.sleep(3)
        if not listed:
            misses += 1
            print("沒有資料（假日？）", ymd)
            continue
        misses = 0
        otc = U.get_otc(day)
        time.sleep(3)
        put(cols, ymd, listed + otc)
        k = len([d for d in cols if cols[d]])
        print("回補", ymd, len(listed), len(otc), f"({k}/{n})")
        if k % 40 == 0:
            save_cols(cols)
            checkpoint(k)
    save_cols(cols)
    dates = load("bt/dates.json", [])
    if dates:
        a = datetime.strptime(dates[0], "%Y%m%d").date()
        merge_ex(fetch_ex(a, datetime.now(TW).date()), dates[0])


if __name__ == "__main__":
    n = int(os.environ.get("BT_BACKFILL") or 0)
    if n:
        backfill(min(n, KEEP))
