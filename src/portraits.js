// All portraits are delivered as one deferred bundle. Loading one reciter
// never creates a reciter-specific network request.
export default import.meta.glob('../mobile/assets/reciters/*.jpg',{eager:true,query:'?inline',import:'default'});
