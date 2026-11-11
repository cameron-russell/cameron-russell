# OMV `mdadm` RAID 1 Degraded Recovery (Proxmox + USB JBOD)

## Environment

- **Host:** Proxmox (`prxmx`) connected to a TerraMaster TDAS USB JBOD.
- **Guest VM:** OpenMediaVault (`omv`) with two 1TB drives passed through from the JBOD:
  - Samsung (`S13PJ90SC15586`) - `/dev/sdb` in OMV
  - Western Digital Black (`WDC WD1003FZEX-00MK2A0`, serial `WD-WCC3F5CXE695`) - `/dev/sdc` in OMV (`/dev/sdb` on Proxmox)
- **Array:** `/dev/md0` - `mdadm` RAID 1, metadata version `1.2`, internal write-intent bitmap.

## What Went Wrong

1. The USB JBOD glitched/dropped the WD drive mid-write while `mdadm` was updating the RAID superblock/bitmap, causing `mdadm` to kick the drive out (`State : clean, degraded`, `[U_]`).
2. After restarting the JBOD and doing a full **Stop -> Start** of the OMV VM in Proxmox (required because an in-guest `reboot` keeps the same host QEMU process and its stale file descriptor), `/dev/sdc` appeared in `lsblk` without `FSTYPE=linux_raid_member`.
3. `mdadm --examine /dev/sdc` reported `No md superblock detected`, and `mdadm --manage /dev/md0 --add /dev/sdc` failed with:
   ```
   mdadm: add new device failed for /dev/sdc as 2: Invalid argument
   mdadm: Cannot read superblock on /dev/sdc
   ```
4. **Root cause:** The interrupted write left a single **torn 4K physical sector** with invalid ECC at byte offset `4096` (512-byte `sector 8`) - the exact location of the `mdadm` v1.2 superblock. Drive firmware marks a bad-ECC sector as a `Current_Pending_Sector` and refuses every **read** to it (`Unrecovered read error` / `Remote I/O error`) until the OS overwrites that full 4K physical sector. Because `mdadm --add` reads offset `4096` before writing a new superblock, it hit the read error and aborted.

## Troubleshooting Steps

1. **Check array and disk state in OMV:**
   ```bash
   mdadm --detail /dev/md0
   cat /proc/mdstat
   lsblk -o NAME,SIZE,MODEL,SERIAL,FSTYPE
   ```
2. **Test raw reads and check kernel errors in OMV:**
   ```bash
   dd if=/dev/sdc of=/dev/null bs=4k count=10
   dmesg | tail -n 30
   ```
   `dmesg` showed `critical medium error, dev sdc, sector 8` (`Sense Key : Medium Error`, `Unrecovered read error`).
3. **Check physical SMART health on Proxmox** (QEMU hides physical SMART attributes inside the guest):
   ```bash
   smartctl -a /dev/disk/by-id/ata-WDC_WD1003FZEX-00MK2A0_WD-WCC3F5CXE695
   ```
   Key attributes:
   - `5 Reallocated_Sector_Ct = 0` (no permanently bad/remapped sectors)
   - `197 Current_Pending_Sector = 1` (1 sector waiting to be overwritten to recalculate ECC or remap)
   - `198 Offline_Uncorrectable = 0`

## The Fix

1. **On Proxmox, overwrite the unreadable 4K superblock/bitmap region with zeros:**
   *(Always use `/dev/disk/by-id/...` on Proxmox because `/dev/sdX` letters differ between Proxmox and OMV.)*
   ```bash
   # Overwrite just the corrupt 4K superblock at block 1 (byte offset 4096):
   dd if=/dev/zero of=/dev/disk/by-id/ata-WDC_WD1003FZEX-00MK2A0_WD-WCC3F5CXE695 bs=4k seek=1 count=1 oflag=direct

   # Or overwrite and platter-flush the first 1 MiB (superblock + internal bitmap):
   dd if=/dev/zero of=/dev/disk/by-id/ata-WDC_WD1003FZEX-00MK2A0_WD-WCC3F5CXE695 bs=4k count=256 oflag=direct,dsync
   ```
2. **Verify reads now succeed on Proxmox:**
   ```bash
   dd if=/dev/disk/by-id/ata-WDC_WD1003FZEX-00MK2A0_WD-WCC3F5CXE695 of=/dev/null bs=4k count=10 iflag=direct
   ```
3. **In OMV, re-add the disk to the array and watch the rebuild:**
   ```bash
   mdadm --manage /dev/md0 --add /dev/sdc
   watch cat /proc/mdstat
   ```

---

## How `dd` Works and What the Numbers Mean

`dd` performs raw, block-level reads and writes directly against a block device, bypassing filesystems.

### 1. Logical Sectors vs. Physical Sectors vs. `mdadm` Offset

From `smartctl`:
```
Sector Sizes: 512 bytes logical, 4096 bytes physical
```
- **Logical sector (`512 bytes`):** The unit Linux `dmesg` and `fdisk` use for addressing (LBA).
  - Logical sectors `0-7` = bytes `0-4095` (first 4 KiB).
  - Logical `sector 8` = `8 * 512 = byte 4096` (start of the second 4 KiB).
- **Physical sector (`4096 bytes` / `4k`):** The actual unit stored on the magnetic platter with a single ECC checksum.
  - Physical 4K block `0` = bytes `0-4095` (logical sectors `0-7`).
  - Physical 4K block `1` = bytes `4096-8191` (logical sectors `8-15`).
- **`mdadm` v1.2 superblock location:** Stored at **4 KiB (`byte 4096`)** from the start of the device, which is **logical `sector 8`** / **4K `block 1`**. The internal write-intent bitmap sits right after it at 8 KiB (`sector 16` / 4K `block 2`).

### 2. Understanding the Read Test and Its Output

```bash
dd if=/dev/disk/by-id/ata-WDC_WD1003FZEX-00MK2A0_WD-WCC3F5CXE695 of=/dev/null bs=4k count=10 iflag=direct
```

- `if=...`: **Input file** - the device to read from.
- `of=/dev/null`: **Output file** - discards the data read; used purely to test if the sectors can be read.
- `bs=4k`: **Block size** - read/write in `4096`-byte chunks (1 physical sector per operation).
- `count=10`: Read `10` blocks (`10 * 4096 = 40,960 bytes`).
- `iflag=direct`: Opens the device with `O_DIRECT`, bypassing the Linux RAM page cache so every read goes directly to the hardware.

Before the fix, this printed:
```
dd: error reading '...': Remote I/O error
1+0 records in
1+0 records out
4096 bytes (4.1 kB, 4.0 KiB) copied, 0.167322 s, 24.5 kB/s
```
- **`1+0 records in` / `1+0 records out`:** Format is `<full blocks>+<partial blocks>`.
  - `1+0` means `dd` read **1 full 4K block** (`block 0`, bytes `0-4095`) and **0 partial blocks**, then hit a fatal `Remote I/O error` as soon as it tried to read the second 4K block (`block 1`, starting at byte `4096` / `sector 8`).
- After the fix, `10+0 records in` / `10+0 records out` (`40960 bytes`) means all 10 blocks (`0` through `9`) read cleanly from the drive.

### 3. Understanding the Write Fix Arguments

```bash
dd if=/dev/zero of=/dev/disk/by-id/ata-WDC_WD1003FZEX-00MK2A0_WD-WCC3F5CXE695 bs=4k seek=1 count=1 oflag=direct,dsync
```

- `if=/dev/zero`: Supplies an endless stream of `0x00` bytes.
- `bs=4k`: **Crucial for clearing a pending sector on a 4K-physical drive.** Because the drive calculates ECC across an entire 4096-byte physical sector, a smaller write (like `bs=512`) would force the drive firmware to read the existing 4K sector first, modify 512 bytes, and write it back - which fails because the existing 4K sector cannot be read. Writing a full aligned `4k` block lets the drive overwrite the entire physical sector and compute fresh ECC without reading the corrupt data first.
- `seek=1`: Skips `1` block (`1 * 4096 = 4096 bytes`) on the **output** (`of=`) device before writing, targeting `block 1` (bytes `4096-8191`, logical `sectors 8-15`). *(Note: `seek=` offsets the output `of=`; `skip=` offsets the input `if=`.)*
- `count=1` (or `count=256`): Writes `1` block (`4 KiB`) or `256` blocks (`256 * 4 KiB = 1 MiB`).
- `oflag=direct,dsync`:
  - `direct`: Bypasses the Linux kernel RAM cache.
  - `dsync`: Forces the drive to flush its onboard DRAM write cache to the physical platter before the command returns, ensuring the sector is immediately rewritten/reverified on the platter.
