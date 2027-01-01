from pathlib import Path
import json

ROOT = Path(".")
def replace_exact(path, old, new, expected=None):
    target = ROOT / path
    text = target.read_text(encoding="utf-8")
    count = text.count(old)
    if expected is not None and count != expected:
        raise SystemExit(f"{path}: expected {expected} occurrence(s), found {count}")
    if count == 0:
        raise SystemExit(f"{path}: expected source pattern not found")
    target.write_text(text.replace(old, new), encoding="utf-8")
    print(f"Patched {path}: {count} replacement(s)")

status_old = ' barStyle="dark-content" backgroundColor={OR_COLORS.surface}'
status_new = ' barStyle="dark-content"'
replace_exact("src/App.tsx", status_old, status_new, 2)
replace_exact("src/screens/customer/CustomerExperience.tsx", status_old, status_new, 1)
replace_exact("src/screens/technician/TechnicianPortal.tsx", status_old, status_new, 3)

replace_exact(
    "src/components/OrMotion.tsx",
    "backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(11, 28, 48, 0.45)' },",
    "backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(11, 28, 48, 0.45)' },",
    1,
)
replace_exact(
    "src/screens/customer/CustomerExperience.tsx",
    "overlayScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(5,18,45,0.42)' },",
    "overlayScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(5,18,45,0.42)' },",
    1,
)
replace_exact(
    "src/screens/technician/TechnicianPortal.tsx",
    "Linking.getInitialURL().then((url) => { if (active) handleUrl(url); });",
    "Linking.getInitialURL().then((url) => { if (active) handleUrl(url ?? null); });",
    1,
)

replace_exact(
    "src/screens/customer/CustomerExperience.tsx",
    ", sectionTitle: { color: OR_COLORS.deepBlue, fontSize: 17, fontWeight: '800', marginTop: 22 }, starRow:",
    ", starRow:",
    1,
)

config = {
  "extends": "expo/tsconfig.base",
  "compilerOptions": {
    "strict": True,
    "noEmit": True,
    "skipLibCheck": True,
    "resolveJsonModule": True
  },
  "include": ["App.tsx", "src/**/*.ts", "src/**/*.tsx", ".expo/types/**/*.ts", "expo-env.d.ts"],
  "exclude": ["supabase/functions"]
}
(ROOT / "tsconfig.json").write_text(json.dumps(config, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("Patched tsconfig.json: mobile app only; Deno functions use their own runtime types.")

# Verify the app's shared legal portal before producing Android builds.
legal_config = ROOT / "src/lib/supabase.ts"
legal_source = legal_config.read_text(encoding="utf-8")
legal_url = "https://wallahanafatimah-png.github.io/aurforhomeservices/"
if f"export const LEGAL_PORTAL_URL = '{legal_url}';" not in legal_source:
    raise SystemExit("The approved UR legal portal URL is missing or incorrect.")
for screen in (
    "src/App.tsx",
    "src/screens/customer/CustomerExperience.tsx",
    "src/screens/technician/TechnicianPortal.tsx",
):
    screen_source = (ROOT / screen).read_text(encoding="utf-8")
    if "LEGAL_PORTAL_URL" not in screen_source:
        raise SystemExit(f"{screen}: legal portal link is not connected.")
print(f"Verified UR terms and privacy portal: {legal_url}")
