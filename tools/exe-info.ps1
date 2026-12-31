# Gives the packed program its own icon, name and version instead of Electron's. Used by tools/pack.js.
param([Parameter(Mandatory)][string]$Exe, [Parameter(Mandatory)][string]$Icon, [Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.IO; using System.Runtime.InteropServices; using System.Text;
public static class ExeInfo {
  delegate bool EachName(IntPtr m, IntPtr type, IntPtr name, IntPtr p); delegate bool EachLang(IntPtr m, IntPtr type, IntPtr name, ushort lang, IntPtr p);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr LoadLibraryEx(string f, IntPtr z, uint flags);
  [DllImport("kernel32")] static extern bool FreeLibrary(IntPtr m);
  [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool EnumResourceNames(IntPtr m, IntPtr type, EachName f, IntPtr p);
  [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool EnumResourceLanguages(IntPtr m, IntPtr type, IntPtr name, EachLang f, IntPtr p);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr BeginUpdateResource(string f, bool clear);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, int size);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool EndUpdateResource(IntPtr h, bool discard);
  static void Must(bool ok) { if (!ok) throw new System.ComponentModel.Win32Exception(); }
  static void Pad(MemoryStream s) { while (s.Length % 4 != 0) s.WriteByte(0); }
  static byte[] Block(string key, byte[] value, int valueLength, short type, params byte[][] inside) {
    var s = new MemoryStream(); var w = new BinaryWriter(s, Encoding.Unicode); w.Write((short)0); w.Write((short)valueLength); w.Write(type); w.Write(Encoding.Unicode.GetBytes(key + "\0")); w.Flush(); Pad(s);
    if (value != null) { w.Write(value); w.Flush(); } foreach (var b in inside) { Pad(s); w.Write(b); w.Flush(); }
    var all = s.ToArray(); BitConverter.GetBytes((short)all.Length).CopyTo(all, 0); return all;
  }
  static byte[] Text(string k, string v) { return Block(k, Encoding.Unicode.GetBytes(v + "\0"), v.Length + 1, 1); }
  public static void Set(string exe, string icon, string name, string version) {
    var found = new List<object[]>(); var m = LoadLibraryEx(exe, IntPtr.Zero, 2); Must(m != IntPtr.Zero);
    foreach (var type in new[] { 14, 16 }) EnumResourceNames(m, (IntPtr)type, (a, t, n, p) => { EnumResourceLanguages(a, t, n, (a2, t2, n2, lang, p2) => { found.Add(new object[] { type, (long)n2 >> 16 == 0 ? (object)(long)n2 : Marshal.PtrToStringUni(n2), lang }); return true; }, IntPtr.Zero); return true; }, IntPtr.Zero);
    FreeLibrary(m);
    var ico = File.ReadAllBytes(icon); int count = BitConverter.ToUInt16(ico, 4); var group = new MemoryStream(); group.Write(ico, 0, 6);
    var h = BeginUpdateResource(exe, false); Must(h != IntPtr.Zero);
    for (int i = 0; i < count; i++) { int o = 6 + 16 * i, size = BitConverter.ToInt32(ico, o + 8), at = BitConverter.ToInt32(ico, o + 12); var one = new byte[size]; Array.Copy(ico, at, one, 0, size); Must(UpdateResource(h, (IntPtr)3, (IntPtr)(1001 + i), 1033, one, size)); group.Write(ico, o, 12); group.Write(BitConverter.GetBytes((short)(1001 + i)), 0, 2); }
    var v = version.Split('.'); int hi = (int.Parse(v[0]) << 16) | int.Parse(v[1]), lo = int.Parse(v[2]) << 16;
    var fix = new MemoryStream(); foreach (var n in new[] { unchecked((int)0xFEEF04BD), 0x10000, hi, lo, hi, lo, 0x3F, 0, 0x40004, 1, 0, 0, 0 }) fix.Write(BitConverter.GetBytes(n), 0, 4);
    var info = Block("VS_VERSION_INFO", fix.ToArray(), 52, 0, Block("StringFileInfo", null, 0, 1, Block("040904B0", null, 0, 1, Text("FileDescription", name), Text("ProductName", name), Text("InternalName", name), Text("OriginalFilename", name + ".exe"), Text("FileVersion", version), Text("ProductVersion", version))), Block("VarFileInfo", null, 0, 1, Block("Translation", BitConverter.GetBytes(0x04B00409), 4, 0)));
    bool versioned = false;
    foreach (var f in found) { bool isIcon = (int)f[0] == 14; var data = isIcon ? group.ToArray() : info; var s = f[1] as string; IntPtr id = s != null ? Marshal.StringToHGlobalUni(s) : (IntPtr)(long)f[1]; Must(UpdateResource(h, (IntPtr)(int)f[0], id, (ushort)f[2], data, data.Length)); versioned |= !isIcon; }
    if (!versioned) Must(UpdateResource(h, (IntPtr)16, (IntPtr)1, 1033, info, info.Length));
    Must(EndUpdateResource(h, false));
  }
}
'@
[ExeInfo]::Set((Resolve-Path -LiteralPath $Exe).Path, (Resolve-Path -LiteralPath $Icon).Path, $Name, $Version)
$i = (Get-Item -LiteralPath $Exe).VersionInfo; if ($i.ProductName -ne $Name -or $i.FileVersion -ne $Version) { throw "The name was not written: '$($i.ProductName)' '$($i.FileVersion)'" }
"$($i.FileDescription) $($i.FileVersion)"
