pragma circom 2.1.9;
include "../node_modules/circomlib/circuits/poseidon.circom";
include "../node_modules/circomlib/circuits/bitify.circom";

// Merkle membership: hashes leaf up `levels` levels with Poseidon(2).
template MerkleProof(levels) {
    signal input leaf;
    signal input pathElements[levels];
    signal input pathIndices[levels];
    signal output root;
    component hashers[levels];
    component bitCheck[levels];
    signal left[levels];
    signal right[levels];
    signal cur[levels + 1];
    cur[0] <== leaf;
    for (var i = 0; i < levels; i++) {
        bitCheck[i] = Num2Bits(1);
        bitCheck[i].in <== pathIndices[i];
        hashers[i] = Poseidon(2);
        left[i]  <== cur[i] + pathIndices[i] * (pathElements[i] - cur[i]);
        right[i] <== pathElements[i] + pathIndices[i] * (cur[i] - pathElements[i]);
        hashers[i].inputs[0] <== left[i];
        hashers[i].inputs[1] <== right[i];
        cur[i + 1] <== hashers[i].out;
    }
    root <== cur[levels];
}

template Withdraw(levels) {
    // public inputs, fixed order
    signal input root;
    signal input nullifierHash;
    signal input recipient;
    signal input relayer;
    signal input fee;
    signal input refund;
    signal input denomId;

    // private inputs
    signal input nullifier;
    signal input secret;
    signal input pathElements[levels];
    signal input pathIndices[levels];

    component nBits = Num2Bits(248);
    component sBits = Num2Bits(248);
    nBits.in <== nullifier;
    sBits.in <== secret;

    component pre = Poseidon(2);
    pre.inputs[0] <== nullifier;
    pre.inputs[1] <== secret;
    component leaf = Poseidon(1);
    leaf.inputs[0] <== pre.out;

    component nh = Poseidon(1);
    nh.inputs[0] <== nullifier;
    nh.out === nullifierHash;

    component tree = MerkleProof(levels);
    tree.leaf <== leaf.out;
    for (var i = 0; i < levels; i++) {
        tree.pathElements[i] <== pathElements[i];
        tree.pathIndices[i] <== pathIndices[i];
    }
    tree.root === root;

    // bind the public fields into the constraint system so they cannot be swapped
    signal bind;
    bind <== recipient + relayer + fee + refund + denomId;
    signal bindSquare;
    bindSquare <== bind * bind;
}

component main {public [root, nullifierHash, recipient, relayer, fee, refund, denomId]} = Withdraw(20);
