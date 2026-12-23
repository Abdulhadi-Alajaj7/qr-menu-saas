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
// This is the unsigned Apple pass content mapping; issuance/signing, device
// registration and APNs are intentionally NOT exposed until configured.
export function appleFields(program,card,location){
 return {
  description:program.name+' · '+card.reward,organizationName:program.name,logoText:program.name,serialNumber:String(card._id),
  storeCard:{primaryFields:[{key:'progress',label:program.name,value:card.stamps+' / '+card.target}],secondaryFields:[{key:'reward',label:'Reward',value:card.reward}],auxiliaryFields:[{key:'code',label:'Card code',value:card.code}]},
  barcodes:[{format:'PKBarcodeFormatQR',message:'vefa:card:'+card.scanToken,messageEncoding:'iso-8859-1',altText:card.code}],
  locations:program.enabled&&location?[{latitude:location.latitude,longitude:location.longitude,relevantText:location.label}]:[]
 };
}
