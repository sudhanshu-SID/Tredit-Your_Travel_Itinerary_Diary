# Tredit Android preview

This app opens the Tredit Amplify preview in a Trusted Web Activity. The site supplies the UI, authentication and offline features. Web updates arrive through the existing preview deployment. Changes to the launcher, signing certificate or origin require a new APK.

## Rebuild the preview

Use Java 17 or 19, Gradle 8.11.1, Android SDK platform 35 and build tools 35.0.1. Set `JAVA_HOME` and `ANDROID_HOME`. From the repository root run `gradle -p android assembleRelease`. Increment the version code before distributing an update.

The preview key lives outside the repository. On the original Windows build profile the following PowerShell signs the output using the Windows-protected password and verifies it before replacing the download.

```powershell
$keyDir = "$env:USERPROFILE\.android\tredit-preview"
$signer = "$env:ANDROID_HOME\build-tools\35.0.1\apksigner.bat"
$release = "android\build\outputs\apk\release"
$pw = Get-Content -LiteralPath "$keyDir\password.dpapi" | ConvertTo-SecureString
try {
    $env:TREDIT_SIGN = [Net.NetworkCredential]::new('', $pw).Password
    & $signer sign --ks "$keyDir\tredit.p12" --ks-key-alias tredit --ks-pass env:TREDIT_SIGN --out "$release\Tredit-preview.apk" "$release\Tredit-release-unsigned.apk"
    if ($LASTEXITCODE) { throw 'Signing failed' }
    & $signer verify --print-certs "$release\Tredit-preview.apk"
    if ($LASTEXITCODE) { throw 'Signature verification failed' }
    Copy-Item -LiteralPath "$release\Tredit-preview.apk" -Destination frontend\public\Tredit-preview.apk
} finally {
    Remove-Item Env:TREDIT_SIGN -ErrorAction SilentlyContinue
}
```

Keep a secure backup of the signing key and its password. The DPAPI file alone cannot unlock the key on a different Windows profile. Keep both files out of Git.

## Changing domains

Before releasing for a different domain, update the launcher URL and origin statement under `src/main`, choose the release application ID and certificate, and update `frontend/public/android-links.json`. The domain must serve that JSON at `/.well-known/assetlinks.json` over HTTPS without redirects. Check the published certificate fingerprint against the signed APK. Without verification the browser may show its address bar.
