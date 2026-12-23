import {readSelected,approvedName} from './index.ts'

function localDate() {
  const today = new Date()
  return [today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-')
}

const help = [
  'node packages/report/cli.ts <en|ar> <report-01.json|report-02.json|report-03.json> [YYYY-MM-DD]',
  'Preview only. Reads one selected synthetic file locally. No model, upload or saved changes. Press Ctrl+C to cancel.',
  'معاينة محلية للملف التجريبي المحدد فقط، دون نموذج أو رفع أو حفظ. للإلغاء اضغط Ctrl+C.',
  'node packages/report/cli.ts ar fixtures/report-01.json'
].join('\n')

if (import.meta.main) {
  const [language,path,date=localDate(),...extra] = process.argv.slice(2)
  const ar = language === 'ar'
  if (!language || language === '--help') {
    console.log(help)
  } else if (!path || (!ar && language !== 'en') || extra.length) {
    console.error(help)
    process.exitCode = 1
  } else {
    try {
      const report = readSelected(path,{language,date})
      console.log(ar ? 'معاينة محلية تجريبية • حساب مباشر دون نموذج • لم يُحفظ التقرير' :
        'Synthetic local preview • deterministic calculation without a model • unsaved')
      console.log(ar ? 'التاريخ' : 'Date',report.date)
      console.log(ar ? 'الفاتورة | الإجمالي − الخصم = الصافي (هللة)' :
        'Invoice | gross − discount = net (halalas)')
      for (const item of report.citations) {
        console.log(item.invoice,'|',item.gross,'−',item.discount,'=',item.net,' ',item.source)
      }
      console.log(ar ? 'الصافي' : 'Total',report.display)
      console.log(approvedName(report.inputDigest)+' SHA-256',report.inputDigest)
    } catch (error) {
      if (error instanceof Error && error.message === 'DATE') {
        console.error(ar ? 'أدخل تاريخًا صحيحًا بصيغة YYYY-MM-DD.' : 'Enter a valid date as YYYY-MM-DD.')
      } else {
        console.error(ar ? 'تعذّرت القراءة. اختر أحد الملفات التجريبية report-01 أو report-02 أو report-03 وحاول مجددًا.' :
          'Cannot read selection. Choose an approved test invoice (report-01, report-02 or report-03) and retry.')
      }
      process.exitCode = 1
    }
  }
}
