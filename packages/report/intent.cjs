// Narrow local desktop boundary. Neither file paths nor authority travel from the renderer.
exports.reportIntent = function reportIntent(value) {
  if(!Array.isArray(value) || ![4,5].includes(value.length) || !value.every(item=>typeof item==='string')) throw Error('intent')
  const [action,language,date,slot,review]=value
  const decision=['approve','cancel','save','pause','resume'].includes(action)
  if(decision ? !review || !/^[0-9a-f]{64}:[0-9a-f-]{36}$/.test(review) : value.length!==4)throw Error('review')
  if(!['prepare','save','open','cancel','recover','pause','resume','approve'].includes(action) ||
      !['en','ar'].includes(language) || !/^[1-9]\d{0,2}$/.test(slot) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000') ||
      new Date(date).toISOString().slice(0,10)!==date) throw Error('invalid')
  return {action,language,date,...(decision?{review}:{}),id:'desk-'+language+'-'+date.replaceAll('-','')+'-'+slot}
}
