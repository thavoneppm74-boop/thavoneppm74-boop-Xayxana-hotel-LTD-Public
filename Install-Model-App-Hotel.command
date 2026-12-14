#!/bin/bash
cd "$(dirname "$0")"

echo "=============================================================="
echo "  ຕົວຕິດຕັ້ງອັດຕະໂນມັດ — Model App Hotel"
echo "  Project ID: model-apps-all-hotel | Shortcut: Model App Hotel"
echo "=============================================================="

if ! command -v node >/dev/null 2>&1; then
  echo "[!] ຍັງບໍ່ພົບ Node.js ໃນເຄື່ອງ Mac ຂອງທ່ານ."
  echo "ກະລຸນາຕິດຕັ້ງ Node.js ຈາກ https://nodejs.org/ ກ່ອນແລ້ວລອງໃໝ່."
  open "https://nodejs.org/"
  read -p "ກົດ Enter ເພື່ອປິດ..."
  exit 1
fi

node install-and-deploy.mjs --target=model
echo ""
read -p "ສຳເລັດແລ້ວ! ກົດ Enter ເພື່ອປິດໜ້າຕ່າງ..."
