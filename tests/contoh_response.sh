#!/bin/bash
# Merekam contoh respons asli API (sukses & error) ke tests/hasil/contoh_response/ untuk 02_CRUD_Contract.
# Pakai database demo baru: DB_DRIVER=sqlite php database/setup.php --demo
# Jalankan: bash tests/contoh_response.sh http://127.0.0.1:8000/api [http://server-db-rusak/api]
B=${1:-http://127.0.0.1:8000/api}
BROKEN=$2
OUT=$(dirname "$0")/hasil/contoh_response
mkdir -p "$OUT"; rm -f "$OUT"/*.txt
JAR=$(mktemp); JARP=$(mktemp)
BESOK=$(date -d tomorrow +%F 2>/dev/null || date -v+1d +%F)
LUSA4=$(date -d "+4 days" +%F 2>/dev/null || date -v+4d +%F)
rec() { # rec nama method url [body] [jar] [header]
  local name=$1 m=$2 u=$3 body=$4 jar=$5 hdr=$6
  local args=(-s -X "$m" -w '\n%{http_code}' -H 'Accept: application/json')
  [ -n "$body" ] && args+=(-H 'Content-Type: application/json' -d "$body")
  [ -n "$jar" ] && args+=(-b "$jar" -c "$jar")
  [ -n "$hdr" ] && args+=(-H "$hdr")
  local res; res=$(curl "${args[@]}" "$u")
  local code=${res##*$'\n'}; local json=${res%$'\n'*}
  { echo "$m ${u#$B}"; [ -n "$body" ] && echo "$body"; echo; echo "HTTP $code"; echo "$json" | python3 -m json.tool --no-ensure-ascii; } > "$OUT/$name.txt"
  echo "$json"
}
LOCK=$(rec 01_lock_201 POST "$B/slot/lock" "{\"id_lapangan\":1,\"tanggal\":\"$LUSA4\",\"jam_mulai\":\"19:00\",\"durasi_jam\":2}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["lock_token"])')
KODE=$(rec 02_create_201 POST "$B/reservasi" "{\"lock_token\":\"$LOCK\",\"nama_pemesan\":\"Bima Aryasatya\",\"no_whatsapp\":\"081355557777\",\"catatan\":\"Main futsal kelas\",\"request_id\":\"contoh-create-0001\"}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["kode_reservasi"])')
rec 03_create_ulang_200 POST "$B/reservasi" "{\"lock_token\":\"$LOCK\",\"nama_pemesan\":\"Bima Aryasatya\",\"no_whatsapp\":\"081355557777\",\"request_id\":\"contoh-create-0001\"}" >/dev/null
rec 04_create_422 POST "$B/reservasi" "{\"lock_token\":\"$LOCK\",\"nama_pemesan\":\"Bi\",\"no_whatsapp\":\"0813-55x\"}" >/dev/null
rec 05_create_409 POST "$B/reservasi" "{\"lock_token\":\"$LOCK\",\"nama_pemesan\":\"Bima Aryasatya\",\"no_whatsapp\":\"081355557777\"}" >/dev/null
rec 06_detail_pemesan_200 GET "$B/reservasi/$KODE?no_whatsapp=081355557777" >/dev/null
rec 07_detail_404 GET "$B/reservasi/SKR-000101-99?no_whatsapp=081355557777" >/dev/null
rec 08_list_401 GET "$B/reservasi" >/dev/null
CSRF=$(rec 09_login_200 POST "$B/auth/login" '{"username":"admin","password":"sehatkuy"}' "$JAR" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["csrf_token"])')
rec 10_list_admin_200 GET "$B/reservasi?status=&sort=tanggal_main&order=asc&per_page=3&page=1" "" "$JAR" >/dev/null
rec 11_list_kosong_200 GET "$B/reservasi?q=zzzz&status=" "" "$JAR" >/dev/null
rec 12_list_sort_422 GET "$B/reservasi?sort=harga&order=acak" "" "$JAR" >/dev/null
rec 13_setujui_200 PATCH "$B/reservasi/$KODE/status" '{"status":"Disetujui"}' "$JAR" "X-CSRF-Token: $CSRF" >/dev/null
rec 14_transisi_409 PATCH "$B/reservasi/$KODE/status" '{"status":"Ditolak","alasan_tolak":"Mencoba menolak yang sudah disetujui"}' "$JAR" "X-CSRF-Token: $CSRF" >/dev/null
CSRFP=$(rec 15_login_petugas_200 POST "$B/auth/login" '{"username":"petugas","password":"sehatkuy"}' "$JARP" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["csrf_token"])')
DITOLAK=$(curl -s -b "$JAR" "$B/reservasi?status=Ditolak" | python3 -c 'import sys,json;d=json.load(sys.stdin)["data"];print(d[0]["kode_reservasi"] if d else "")')
rec 16_arsip_petugas_403 DELETE "$B/reservasi/$DITOLAK" "" "$JARP" "X-CSRF-Token: $CSRFP" >/dev/null
rec 17_arsip_pengelola_200 DELETE "$B/reservasi/$DITOLAK" "" "$JAR" "X-CSRF-Token: $CSRF" >/dev/null
rec 18_batal_bukan_pemilik_403 PATCH "$B/reservasi/SKR-$(date +%y%m%d)-01/status" '{"status":"Dibatalkan","no_whatsapp":"089900001111"}' >/dev/null
rec 19_json_rusak_400 POST "$B/reservasi" '{"nama_pemesan": "Bima",' >/dev/null
[ -n "$BROKEN" ] && rec 20_server_error_500 GET "$BROKEN/lapangan" >/dev/null
rm -f "$JAR" "$JARP"
ls "$OUT"
