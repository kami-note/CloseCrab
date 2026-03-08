import { QwenAssistantAdapter } from './src/infrastructure/qwen/QwenAssistantAdapter.js';
import dotenv from 'dotenv';                                                             
    
dotenv.config();                                                                         
    
async function testQwen() {                                                              
  console.log('--- Testando Adaptador Qwen ---');                                        
  const adapter = new QwenAssistantAdapter();                                            
    
  console.log('Verificando disponibilidade...');                                         
  const available = await adapter.isAvailable();                                         
    
  if (available) {                                                                       
    console.log('✅ Qwen SDK está disponível e funcionando!');                           
  } else {                                                                               
   console.error('❌ Qwen SDK ainda não está disponível. Verifique os logs.');          
  }                                                                                      
}                                                                                        
    
testQwen().catch(console.error);                                                         