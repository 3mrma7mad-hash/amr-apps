#!/data/data/com.termux/files/usr/bin/bash
# مثبّت بسه بأمر واحد — مصمم لناس مش عارفين يتعاملوا مع Termux.
# الاستخدام:  curl -sL https://3mrma7mad-hash.github.io/amr-apps/bessa/install.sh | bash
set -u

BASE_URL="${BESSA_BASE_URL:-https://3mrma7mad-hash.github.io/amr-apps/bessa}"
APP_DIR="$HOME/bessa"
ENV_FILE="$APP_DIR/.env"
TEST_MODE="${BESSA_INSTALL_TEST:-0}"

say()  { printf '%s\n' "$*"; }
step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die()  { printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

# قراءة من الكيبورد. مهم: لما الأمر بيتنفّذ بـ curl | bash، الـstdin هو السكربت نفسه،
# فبنقرا من /dev/tty عشان ماناكلش السكربت بدل ما نقرا الرقم.
ask() {
  _prompt="$1"
  _answer=""
  if [ "$TEST_MODE" != "1" ] && [ -r /dev/tty ]; then
    printf '%s' "$_prompt" > /dev/tty
    IFS= read -r _answer < /dev/tty || _answer=""
  else
    printf '%s' "$_prompt" >&2
    IFS= read -r _answer || _answer=""
  fi
  printf '%s' "$_answer"
}

# ---------- ١) لازم يكون داخل Termux ----------
step "بنتأكد إنك داخل Termux"
if [ "$TEST_MODE" != "1" ]; then
  [ -n "${PREFIX:-}" ] || die "ده مش Termux. نزّل تطبيق Termux من F-Droid (أو GitHub releases) وافتحه وكرر الأمر جواه."
  case "$PREFIX" in
    *com.termux*) : ;;
    *) die "ده مش Termux. الأمر ده بيتنفّذ جوه تطبيق Termux بس." ;;
  esac
fi

# ---------- ٢) الحزم ----------
step "بنثبّت الحزم الأساسية (ممكن تاخد شوية دقايق)"
if [ "$TEST_MODE" != "1" ]; then
  pkg update -y >/dev/null 2>&1 || die "فشل تحديث قائمة الحزم. اتأكد إن النت شغال وجرب تاني."
  pkg install -y nodejs python ffmpeg libwebp unzip curl >/dev/null 2>&1 \
    || die "فشل تثبيت الحزم. جرب: pkg install -y nodejs python ffmpeg libwebp unzip curl"
  # yt-dlp: بنجرب حزمة Termux الأول، وبعدها pip
  if ! command -v yt-dlp >/dev/null 2>&1; then
    pkg install -y yt-dlp >/dev/null 2>&1 || pip install -U yt-dlp >/dev/null 2>&1 || say "⚠ yt-dlp مش متثبت — أمر .نزل و.صوت مش هيشتغلوا لحد ما تثبته: pip install -U yt-dlp"
  fi
fi
command -v node >/dev/null 2>&1 || die "node مش موجود بعد التثبيت — جرب تقفل Termux وتفتحه تاني وأعد الأمر."

# ---------- ٣) تنزيل النسخة والتحقق منها ----------
step "بننزّل آخر نسخة من الموقع"
TMP_BASE="${TMPDIR:-$HOME}"
[ -d "$TMP_BASE" ] || TMP_BASE=/tmp
TMP_DIR="$(mktemp -d "$TMP_BASE/bessa-install.XXXXXX")" || die "مش قادر أعمل مجلد مؤقت."
trap 'rm -rf "$TMP_DIR"' EXIT

curl -fsSL "$BASE_URL/latest.json?t=$(date +%s)" -o "$TMP_DIR/latest.json" \
  || die "مش قادر أنزّل latest.json — اتأكد إن النت شغال."

WANT_SHA="$(sed -n 's/.*"sha256"[[:space:]]*:[[:space:]]*"\([0-9a-f]\{64\}\)".*/\1/p' "$TMP_DIR/latest.json" | head -1)"
ZIP_URL="$(sed -n 's/.*"zip"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$TMP_DIR/latest.json" | head -1)"
[ -n "$WANT_SHA" ] || die "ملف النسخة على الموقع مش سليم (مفيش sha256)."
[ -n "$ZIP_URL" ] || ZIP_URL="$BASE_URL/bessa-update.zip"

curl -fsSL "$ZIP_URL?t=$(date +%s)" -o "$TMP_DIR/bessa.zip" || die "تنزيل النسخة فشل — جرب تاني."
GOT_SHA="$(sha256sum "$TMP_DIR/bessa.zip" | cut -d' ' -f1)"
[ "$GOT_SHA" = "$WANT_SHA" ] || die "الملف اللي نزل مش مطابق للنسخة على الموقع (هاش مختلف). جرب تاني، ولو اتكرر بلّغ اللي عمل البوت."

# ---------- ٤) فك الضغط ----------
step "بنفك الضغط في $APP_DIR"
mkdir -p "$APP_DIR" || die "مش قادر أعمل مجلد $APP_DIR."
if [ -f "$ENV_FILE" ]; then
  say "• عندك نسخة قديمة — هحدّث الكود وأسيب إعداداتك وجلستك زي ما هما."
fi
unzip -o -q "$TMP_DIR/bessa.zip" -d "$APP_DIR" || die "فك الضغط فشل."
[ -f "$APP_DIR/package.json" ] || die "النسخة اللي نزلت مفيهاش package.json — النسخة على الموقع ناقصة، بلّغ اللي عمل البوت."

# ---------- ٥) مكتبات البوت ----------
step "بنثبّت مكتبات البوت (أول مرة ممكن تاخد كام دقيقة)"
command -v npm >/dev/null 2>&1 || die "npm مش موجود. في Termux بييجي مع: pkg install -y nodejs"
if [ "$TEST_MODE" != "1" ]; then
  ( cd "$APP_DIR" && npm install --omit=optional --no-audit --no-fund ) \
    || die "تثبيت المكتبات فشل. اتأكد إن النت شغال وجرب الأمر تاني — مش هيفقد أي حاجة، هيكمّل من مكانه."
  [ -d "$APP_DIR/node_modules/baileys" ] || die "المكتبات اتثبتت بس baileys مش موجود — جرب تمسح $APP_DIR/node_modules وأعد الأمر."
fi

# ---------- ٦) الإعدادات ----------
if [ -f "$ENV_FILE" ]; then
  step "الإعدادات موجودة — مش هلمسها"
  say "• $ENV_FILE زي ما هو."
else
  step "إعدادات أول مرة"
  say "اكتب رقم واتساب اللي البوت هيشتغل عليه (بصيغة دولية من غير +، مثال 201000000000):"
  PHONE="$(ask '> ' | tr -cd '0-9')"
  [ "${#PHONE}" -ge 8 ] || die "الرقم مش صح. لازم أرقام بس بصيغة دولية (مثال 201000000000)."

  say "اسم البوت اللي هيظهر في الردود (Enter = بسه):"
  BOT_NAME_INPUT="$(ask '> ')"
  # تنضيف الاسم قبل ما يتكتب: مفيش $ ولا ` ولا \\ ولا سطر جديد (الملف بيتكتب بـheredoc)
  BOT_NAME_INPUT="$(printf '%s' "$BOT_NAME_INPUT" | tr -d '$`\\"\r' | cut -c1-40)"
  [ -n "$BOT_NAME_INPUT" ] || BOT_NAME_INPUT="بسه"

  SESSION_DIR="$HOME/bessa-data-$(printf '%s' "$PHONE" | tail -c 5)"
  [ -e "$SESSION_DIR" ] && SESSION_DIR="${SESSION_DIR}-$(date +%s)"

  cat > "$ENV_FILE" <<EOF
# إعدادات بسه — اتولدت تلقائيًا
BOT_NAME=$BOT_NAME_INPUT
INSTANCE_NAME=$BOT_NAME_INPUT
BOT_NUMBER=$PHONE
OWNER_NUMBER=$PHONE
SESSION_DIR=$SESSION_DIR
MEDIA_ENGINE=ffmpeg
FFMPEG_PATH=ffmpeg
TEXT_STICKERS=on
COUNTRY_CODE=20
LOG_LEVEL=info
PAIRING_MODE=code
ON_LOGOUT=restart
GAME_ALLOW_OPPONENT=true
DOWNLOAD_MAX_MB=64
SELF_UPDATE=on
PORT=8080
OWNER_ONLY=true
# الموديل: المفتاح مايتكتبش هنا — بيتحط بأمر bessa key set بعد التثبيت
AI_MODEL=gemini-2.5-flash
AI_DAILY_LIMIT=180
AI_MAX_CHARS=700
TASK_MAX_STEPS=12
TASK_MAX_MINUTES=5
DANGER_WINDOW_MINUTES=60
EOF
  say "• الإعدادات اتكتبت في $ENV_FILE"
fi

# ---------- ٧) التشغيل التلقائي بعد الريستارت ----------
step "بنظبّط التشغيل التلقائي"
if [ -f "$APP_DIR/termux/boot-bessa.sh" ]; then
  mkdir -p "$HOME/.termux/boot"
  cp "$APP_DIR/termux/boot-bessa.sh" "$HOME/.termux/boot/bessa.sh"
  chmod +x "$HOME/.termux/boot/bessa.sh"
  say "• اتنسخ في ~/.termux/boot/bessa.sh"

  # أمر bessa في $PREFIX/bin — ستَب صغير بينادي سكربت الريبو، فالتحديثات بتوصله
  if [ -n "${PREFIX:-}" ] && [ -d "$PREFIX/bin" ]; then
    cat > "$PREFIX/bin/bessa" <<'WRAP'
#!/data/data/com.termux/files/usr/bin/bash
exec bash "$HOME/bessa/termux/bessa-cli.sh" "$@"
WRAP
    chmod +x "$PREFIX/bin/bessa" 2>/dev/null || true
    say "• أمر bessa اتثبت — اكتب: bessa help"
  fi
else
  say "⚠ ملف التشغيل التلقائي مش موجود في النسخة — كمّل عادي، والبوت هيشتغل يدوي."
fi
say ""
say "لازم تعمل حاجتين عشان يشتغل لوحده بعد ما التليفون يقفل ويفتح:"
say "  ١) نزّل تطبيق Termux:Boot من نفس مصدر Termux عندك (F-Droid مع F-Droid، وGitHub مع GitHub)."
say "  ٢) افتح Termux:Boot مرة واحدة بالضغط على أيقونته."
say "وفي إعدادات التليفون: اسمح لـTermux بالتشغيل التلقائي وشيله من توفير الطاقة."

# ---------- ٨) التشغيل ----------
step "كل حاجة جاهزة"
say "هيطلعلك كود ربط. افتح واتساب > الأجهزة المرتبطة > ربط جهاز > الربط برقم الهاتف واكتبه."
say "للإيقاف: bessa stop   — وللتشغيل: bessa start   (bessa help يوريك الباقي)"
say ""

if [ "$TEST_MODE" = "1" ]; then
  say "(وضع الاختبار — مش هشغّل البوت)"
  exit 0
fi

cd "$APP_DIR" || die "مش قادر أفتح $APP_DIR."
exec bash "$APP_DIR/termux/start-bessa.sh"
