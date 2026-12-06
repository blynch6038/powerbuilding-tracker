import type {CustomTemplate} from './customWorkouts';
import {templates,saveTemplate} from './customWorkouts';
import {supabase} from './client';
// Prescriptions confirmed in the Fitbod extraction conversation. IDs are scoped by account.
// Never overwrite an existing template, including an archived or edited template.
export const fitbodTemplates: Pick<CustomTemplate,'id'|'name'|'exercises'>[] = [
  {
    "id": "f17b0d00-0000-4000-8000-000000000001",
    "name": "Golf Workout",
    "exercises": [
      {
        "id": "f17b0d00-0000-4000-8000-000000000101",
        "exercise_name": "Farmer's Walk",
        "group_id": null,
        "group_kind": "individual",
        "sets": 3,
        "reps": null,
        "weight_lb": 50,
        "distance_ft": 150,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000102",
        "exercise_name": "Kettlebell Halo",
        "group_id": null,
        "group_kind": "individual",
        "sets": 3,
        "reps": 10,
        "weight_lb": 45,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000103",
        "exercise_name": "Kettlebell around the World",
        "group_id": null,
        "group_kind": "individual",
        "sets": 3,
        "reps": 10,
        "weight_lb": 50,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000104",
        "exercise_name": "Alternating Single Arm Kettlebell Swing",
        "group_id": null,
        "group_kind": "individual",
        "sets": 3,
        "reps": 10,
        "weight_lb": 50,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000105",
        "exercise_name": "Single Leg Kettlebell Deadlift",
        "group_id": null,
        "group_kind": "individual",
        "sets": 3,
        "reps": 10,
        "weight_lb": 45,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000106",
        "exercise_name": "Gorilla Rows",
        "group_id": null,
        "group_kind": "individual",
        "sets": 3,
        "reps": 10,
        "weight_lb": 50,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000107",
        "exercise_name": "Plank With Dumbbell Pull Through",
        "group_id": null,
        "group_kind": "individual",
        "sets": 3,
        "reps": 10,
        "weight_lb": 50,
        "distance_ft": null,
        "duration_seconds": null
      }
    ]
  },
  {
    "id": "f17b0d00-0000-4000-8000-000000000002",
    "name": "AB Workout",
    "exercises": [
      {
        "id": "f17b0d00-0000-4000-8000-000000000201",
        "exercise_name": "Farmer's Walk",
        "group_id": null,
        "group_kind": "individual",
        "sets": 3,
        "reps": null,
        "weight_lb": 75,
        "distance_ft": 150,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000202",
        "exercise_name": "Kettlebell Halo",
        "group_id": "f17b0d00-0000-4000-8000-000000000301",
        "group_kind": "superset",
        "sets": 3,
        "reps": 10,
        "weight_lb": 45,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000203",
        "exercise_name": "Kettlebell around the World",
        "group_id": "f17b0d00-0000-4000-8000-000000000301",
        "group_kind": "superset",
        "sets": 3,
        "reps": 10,
        "weight_lb": 50,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000204",
        "exercise_name": "Crunches",
        "group_id": "f17b0d00-0000-4000-8000-000000000302",
        "group_kind": "superset",
        "sets": 3,
        "reps": 10,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000205",
        "exercise_name": "Alternating Heel Touch",
        "group_id": "f17b0d00-0000-4000-8000-000000000302",
        "group_kind": "superset",
        "sets": 3,
        "reps": 10,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000206",
        "exercise_name": "Scissor Kick",
        "group_id": "f17b0d00-0000-4000-8000-000000000303",
        "group_kind": "superset",
        "sets": 3,
        "reps": 10,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000207",
        "exercise_name": "Scissor Crossover Kick",
        "group_id": "f17b0d00-0000-4000-8000-000000000303",
        "group_kind": "superset",
        "sets": 3,
        "reps": 10,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000208",
        "exercise_name": "Up Dog",
        "group_id": "f17b0d00-0000-4000-8000-000000000304",
        "group_kind": "circuit",
        "sets": 3,
        "reps": null,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": 15
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000209",
        "exercise_name": "Downward Dog",
        "group_id": "f17b0d00-0000-4000-8000-000000000304",
        "group_kind": "circuit",
        "sets": 3,
        "reps": null,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": 15
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000210",
        "exercise_name": "Child's Pose",
        "group_id": "f17b0d00-0000-4000-8000-000000000304",
        "group_kind": "circuit",
        "sets": 3,
        "reps": null,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": 15
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000211",
        "exercise_name": "Pigeon Pose",
        "group_id": "f17b0d00-0000-4000-8000-000000000304",
        "group_kind": "circuit",
        "sets": 3,
        "reps": null,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": 15
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000212",
        "exercise_name": "Bird Dog",
        "group_id": "f17b0d00-0000-4000-8000-000000000305",
        "group_kind": "superset",
        "sets": 3,
        "reps": 10,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000213",
        "exercise_name": "Cat Cow",
        "group_id": "f17b0d00-0000-4000-8000-000000000305",
        "group_kind": "superset",
        "sets": 3,
        "reps": 10,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000214",
        "exercise_name": "Thoracic Spine Rotation",
        "group_id": "f17b0d00-0000-4000-8000-000000000306",
        "group_kind": "superset",
        "sets": 3,
        "reps": 10,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": null
      },
      {
        "id": "f17b0d00-0000-4000-8000-000000000215",
        "exercise_name": "Thread The Neddle",
        "group_id": "f17b0d00-0000-4000-8000-000000000306",
        "group_kind": "superset",
        "sets": 3,
        "reps": null,
        "weight_lb": null,
        "distance_ft": null,
        "duration_seconds": 15
      }
    ]
  }
];
export async function importFitbodTemplates(userId:string){
 const {data,error}=await supabase.auth.getSession();
 if(error||data.session?.user.id!==userId)throw new Error('Sign in to the intended account before importing.');
 let existing=await templates(userId);
 const imported:string[]=[], skipped:string[]=[];
 for(const item of fitbodTemplates){
  if(existing.some(t=>t.id===item.id||t.name.trim().toLowerCase()===item.name.toLowerCase())){skipped.push(item.name);continue;}
  const current=await supabase.auth.getSession();
  if(current.error||current.data.session?.user.id!==userId)throw new Error('Account changed; import stopped.');
  try{await saveTemplate({...structuredClone(item),user_id:userId,version:0,archived_at:null},true);imported.push(item.name);}
  catch(e){existing=await templates(userId);if(existing.some(t=>t.id===item.id)){skipped.push(item.name);continue;}throw e;}
 }
 return {imported,skipped};
}
