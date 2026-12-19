@echo off
title BestBill POS - Allow LAN Port 5000 in Windows Firewall
echo =====================================================================
echo  BestBill POS - Configure Windows Firewall for Captain / Mobile App
echo =====================================================================
echo.
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [!] Please right-click this file and choose "Run as administrator".
    echo.
    pause
    exit /b 1
)

echo Adding inbound Windows Firewall rule for TCP Port 5000 (Private and Domain/Public)...
netsh advfirewall firewall delete rule name="BestBill POS Server (TCP 5000)" >nul 2>&1
netsh advfirewall firewall add rule name="BestBill POS Server (TCP 5000)" dir=in action=allow protocol=TCP localport=5000 profile=any enable=yes

echo.
echo [OK] Port 5000 is now allowed through Windows Defender Firewall.
echo      Waiter phones and the BestBill Captain APK can now connect reliably.
echo.
echo Tip: Also make sure your Wi-Fi network profile is set to PRIVATE in Windows Settings,
echo      and PC Sleep Mode is turned OFF (set to Never).
echo.
pause
