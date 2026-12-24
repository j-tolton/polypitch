#pragma once
#include <array>
#include <vector>
namespace polypitch {
constexpr int RIDGE_FRAMES_CENTRE=16,RIDGE_AGE_FULL=5;
constexpr double RIDGE_STRONG=.25;
// Target notes as a bitmask of pitch classes, C is bit 0. ANY_NOTE makes every note a target.
constexpr int ANY_NOTE=-1;
// A scale can change with direction, as the melodic minor does. Bits 0 to 11 are then every note it
// uses either way, and bits 12 to 23 mark those used only coming down: going up, each is a semitone higher.
constexpr int targetsFor(int allNotes,int downOnly){return allNotes|downOnly<<12;}
struct Ridge {
 double m=0,w=0,core=0,centre=0,tint=0,prev=0,prev2=0;
 double sure=0; // 0 to 1: how sure this is the note being played, so it can be drawn boldly. See markSure.
 double peak=0; // Strength of a spectral peak at this pitch, when asked for: see markPeaks.
 int age=0,from=-1;
 bool hasPrev=false,hasPrev2=false,inTune=false;
};
// Follows which way the melody is moving, to choose the targets for each frame.
class MelodyDirection {
public:
 // Call once for every frame, in order. Gives the plain targets that count in this frame.
 int follow(const std::vector<Ridge>& rs,int targets);
 void reset(){*this=MelodyDirection();}
private:
 int frame=0,noteBirth=0,quiet=0,direction=0; // 1 is up, -1 is down, 0 is not known.
 bool hasNote=false;
 double note=0;
};
double targetCents(double m,int targets);
double inTuneAmount(double cents);
double ridgeAlpha(const Ridge&);
// Offset is in semitones: how far the reference pitch is from A=440.
void tintRidges(std::vector<Ridge>& rs,const std::vector<Ridge>* prev,int targets,double offset=0);
// Sets each ridge's sure from how long it has lasted, how strong it is, whether it leads its
// frame and whether it's only an overtone of a stronger ridge. It eases, so it doesn't flicker.
void markSure(std::vector<Ridge>& rs,const std::vector<Ridge>* prev);
// Turns each frame of the engine's lanes into ridges linked to the frame before.
class Tracker {
public:
 // Live, a frame's weak ridges are dropped at once. With the whole recording to judge them
 // against, more votes and a lower floor keep them as candidates for refineTrace.
 explicit Tracker(int voteCount=128,double rankFloor=.08):maxVotes(voteCount),floorRank(rankFloor){}
 const std::vector<Ridge>& track(const float* field,const float* measured,int laneCount,bool canBridge,int targets,double offset=0);
 // After the frames have been retinted, the next frame must continue from the new colours.
 void adoptTints(const std::vector<Ridge>& latest);
 void reset();
private:
 struct Vote{double m,w;};
 struct Trail{std::array<double,RIDGE_FRAMES_CENTRE> m;int count=0;};
 int maxVotes;
 double floorRank;
 std::vector<float> weights;
 std::vector<Vote> votes;
 std::vector<Ridge> found,last,next;
 std::vector<Trail> lastTrails,nextTrails;
 MelodyDirection melody;
 void makeVotes(const float* field,const float* measured,int laneCount);
 void findRidges();
 void linkRidges(bool canBridge);
};
}
