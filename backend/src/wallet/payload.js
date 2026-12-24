// Provider-specific data only. Never include the browser recovery secret,
// secret hash, email, phone number or any signing credentials in a pass.
export function googlePayload({issuerId,origin,locale='en'},program,card,location){
 const classId=issuerId+'.vefa_'+String(program._id);
 const objectId=issuerId+'.vefa_'+String(card._id);
 const label=({ar:'الأختام',tr:'Damgalar',en:'Stamps'})[locale]??'Stamps';
 return {
  classData:{id:classId,issuerName:program.name,programName:program.name,reviewStatus:'UNDER_REVIEW',
   programLogo:{sourceUri:{uri:origin+'/api/v1/wallet/logo/'+program.slug}},hexBackgroundColor:program.color,allowMultipleUsersPerObject:false},
  objectData:{id:objectId,classId,state:program.enabled?'ACTIVE':'INACTIVE',accountId:card.code,accountName:program.name,
   barcode:{type:'QR_CODE',value:'vefa:card:'+card.scanToken,alternateText:card.code},
   loyaltyPoints:{label,balance:{int:card.stamps}},
   textModulesData:[{id:'reward',header:({ar:'المكافأة',tr:'Ödül',en:'Reward'})[locale]??'Reward',body:card.reward},{id:'progress',header:label,body:card.stamps+' / '+card.target}],
   merchantLocations:program.enabled&&location?[{latitude:location.latitude,longitude:location.longitude}]:[]}
 };
}
// The signed Apple pass uses the same QR, snapshot reward and manual code
// as the browser card. Location relevance is evaluated on the device.
export function appleFields(program,card,location,locale='en'){
 const c=({en:{progress:'Stamps',reward:'Reward',code:'Card code',status:'Status',ready:'Reward ready',collect:'Collecting stamps',paused:'Unavailable',change:'Stamps: %@',redeemed:'Rewards collected'},tr:{progress:'Damgalar',reward:'Ödül',code:'Kart kodu',status:'Durum',ready:'Ödül hazır',collect:'Damga toplanıyor',paused:'Kullanılamıyor',change:'Damgalar: %@',redeemed:'Alınan ödüller'},ar:{progress:'الأختام',reward:'المكافأة',code:'رمز البطاقة',status:'الحالة',ready:'المكافأة جاهزة',collect:'جمع الأختام',paused:'غير متاحة',change:'الأختام: %@',redeemed:'المكافآت المستلمة'}})[locale]??{progress:'Stamps',reward:'Reward',code:'Card code',status:'Status',ready:'Reward ready',collect:'Collecting stamps',paused:'Unavailable',change:'Stamps: %@',redeemed:'Rewards collected'};
 const rgb=[1,3,5].map(i=>parseInt(program.color.slice(i,i+2),16));
 const light=(rgb[0]*299+rgb[1]*587+rgb[2]*114)/1000>150;
 return {
  description:program.name+' · '+card.reward,organizationName:program.name,logoText:program.name,serialNumber:String(card._id),
  backgroundColor:'rgb('+rgb.join(',')+')',foregroundColor:light?'rgb(22,42,33)':'rgb(255,255,255)',labelColor:light?'rgb(35,65,45)':'rgb(230,245,230)',voided:!program.enabled,
  storeCard:{primaryFields:[{key:'progress',label:c.progress,value:card.stamps+' / '+card.target,changeMessage:c.change}],secondaryFields:[{key:'reward',label:c.reward,value:card.reward}],auxiliaryFields:[{key:'status',label:c.status,value:!program.enabled?c.paused:card.stamps===card.target?c.ready:c.collect}],backFields:[{key:'code',label:c.code,value:card.code},{key:'redeemed',label:c.redeemed,value:String(card.redeemed??0)}]},
  barcodes:[{format:'PKBarcodeFormatQR',message:'vefa:card:'+card.scanToken,messageEncoding:'iso-8859-1',altText:card.code}],
  locations:program.enabled&&location?[{latitude:location.latitude,longitude:location.longitude,relevantText:location.nearbyText||location.label}]:[]
 };
}
