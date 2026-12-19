// solc-js ships no type declarations; only compile() is used (contract build script and tests).
declare module "solc" {
  const solc: { compile(input: string): string };
  export default solc;
}
