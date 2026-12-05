const fs = require('fs');
const path = require('path');

const KEEP_LOCALES = new Set(['zh-CN.pak', 'en-US.pak']);

exports.default = async function afterPack(context) {
  const localesDir = path.join(context.appOutDir, 'locales');
  if (!fs.existsSync(localesDir)) {
    return;
  }

  let removedCount = 0;
  let savedBytes = 0;
  for (const entry of fs.readdirSync(localesDir)) {
    if (!entry.endsWith('.pak') || KEEP_LOCALES.has(entry)) {
      continue;
    }
    const target = path.join(localesDir, entry);
    try {
      const stat = fs.statSync(target);
      fs.unlinkSync(target);
      removedCount += 1;
      savedBytes += stat.size;
    } catch {
      // 忽略单文件清理异常
    }
  }

  const savedMb = (savedBytes / (1024 * 1024)).toFixed(2);
  console.log(`[afterPack] 已裁剪 ${removedCount} 个冗余语言包，节省约 ${savedMb} MB（保留 zh-CN.pak / en-US.pak）`);
};
