R="bash $(readlink -f /tmp/h)/../md/harness/bigRun.sh"
B="&bigger=waves"; H="&shotruin=near:rumbling"
for i in 1 2 3; do
$R d-$i 420 "$B&shotroyal=40.6"
$R g-$i 420 "$B&shotroyal=40.1:green"
$R b-$i 420 "$B&shotroyal=40.2:roused"
$R c-$i 420 "$B&shotroyal=40.6$H"
$R f-$i 420 "$B&shotroyal=40.2:roused$H"
$R e-$i 420 "$B&shotenforcer=45,crowd$H"
done; echo ALLDONE
