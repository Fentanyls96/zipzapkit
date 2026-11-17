declare module 'papaparse' {
  interface Result { data: string[][]; errors: {code:string;message:string;row?:number}[]; meta: {delimiter:string;linebreak:string;cursor:number} }
  const Papa: {parse(text:string, config?:{delimiter?:string;quoteChar?:string;escapeChar?:string;skipEmptyLines?:boolean;preview?:number}):Result;unparse(rows:string[][],config?:{delimiter?:string;newline?:string;quotes?:boolean}):string};
  export default Papa;
}
