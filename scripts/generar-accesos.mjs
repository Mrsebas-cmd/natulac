import { generarClave } from '../tienda/acceso.mjs'

const johan = generarClave()
const familia = generarClave()

console.log('Entrega a cada persona solo su clave. Guarda las huellas en los secretos del servidor.')
console.log('Clave de Johan:', johan.clave)
console.log('Clave de Familia:', familia.clave)
console.log('ADMIN_HUELLA_JOHAN=' + johan.huella)
console.log('ADMIN_HUELLA_FAMILIA=' + familia.huella)
