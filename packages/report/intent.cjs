// Narrow local desktop boundary. Neither file paths nor authority travel from the renderer.
exports.reportIntent = function reportIntent(value) {
  if(!Array.isArray(value) || value.length!==4 || !value.every(item=>typeof item==='string')) throw Error('intent')
  const [action,language,date,slot]=value
  if(!['prepare','save','open','cancel','recover'].includes(action) ||
      !['en','ar'].includes(language) || !/^[1-9]\d{0,2}$/.test(slot) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000') ||
      new Date(date).toISOString().slice(0,10)!==date) throw Error('invalid')
  return {action,language,date,id:'desk-'+language+'-'+date.replaceAll('-','')+'-'+slot}
}
