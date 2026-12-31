import sys
from pathlib import Path

# Add medcrypt-vault root directory so ``backend.*`` is the single canonical namespace
vault_dir = str(Path(__file__).resolve().parent.parent.parent)
if vault_dir not in sys.path:
    sys.path.insert(0, vault_dir)
