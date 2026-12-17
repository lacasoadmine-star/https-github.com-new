export declare function providerDelivery(application:{fetch(request:Request):Promise<Response>},env?:NodeJS.ProcessEnv):(request:Request)=>Promise<Response>;
